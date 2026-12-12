import { collect } from "#gsl/memory";
import { cancellationCode } from "../../run-state.js";
import { HALF, halfBits } from "../math.js";
import {
  ArenaViews,
  DISK_PAGE,
  SharedColumn,
} from "../storage/SharedColumn.js";
import { Parts } from "../storage/spill.js";
import { Lookup, NONE, writeEntry } from "./lookup.js";
import {
  INVALID,
  LATER,
  Merger,
  SH_DIMS,
  Similarities,
  filterRecord,
  refresh,
  validRecord,
} from "./records.js";
import {
  BASE,
  BLEND,
  COLLECT,
  COLLECTED,
  COPY,
  COUNT,
  DIMS,
  DONE,
  END,
  ENTER,
  ENTER_GATHERED,
  FAILED,
  GEN,
  JOB,
  MISS,
  NEXT,
  SEARCH_AHEAD,
  SEARCH_SORTED,
  SIZE,
  START,
  STRIDE,
  VERSION,
} from "./round.js";

const TYPES = { Float32Array, Float64Array, Uint16Array, Uint32Array };
// The slot of the cell of merged center `m` that the last find visited: the
// query's cell or the cell of its best, at `b`; NONE if neither.
export function hint(lookup, m, q, b) {
  const x = lookup.cell(m[0], 0);
  const y = lookup.cell(m[1], 1);
  const z = lookup.cell(m[2], 2);
  if (
    x === lookup.cell(q[0], 0) &&
    y === lookup.cell(q[1], 1) &&
    z === lookup.cell(q[2], 2)
  )
    return lookup.home;
  if (
    x === lookup.cell(b[0], 0) &&
    y === lookup.cell(b[1], 1) &&
    z === lookup.cell(b[2], 2)
  )
    return lookup.near;
  return NONE;
}

// One thread's share of the rounds.
export class Task {
  constructor(shared) {
    Object.assign(this, shared);
    this.version = -1;
    this.query = new Float64Array(14);
    this.other = new Float64Array(14);
    this.merged = new Float64Array(16);
    this.tuple = new Float64Array(13);
    this.merger = new Merger();
    this.similarities = new Similarities();
    // For the columns of searches: entries, slots and gone.
    this.parts = new Parts(this.diskVersions);
    this.views = new ArenaViews();
  }

  use(state) {
    this.version = state.version;
    this.views.use(state.arenas, state.generation);
    const views = this.views;
    if (state.entries) {
      const [entries, slots, gone] = [
        [state.entries, Float32Array],
        [state.slots, Uint32Array],
        [state.gone, Uint32Array],
      ].map(
        ([directory, Type], i) =>
          new SharedColumn(
            views,
            directory,
            Type,
            state.files[i],
            this.parts,
            i,
          ),
      );
      this.lookup = new Lookup(
        entries,
        slots,
        gone,
        state.capacity,
        state.step,
        state.origin,
      );
    }
    if (state.column)
      this.column = new SharedColumn(views, state.column, Uint16Array);
    if (state.splatRecords) {
      this.withinDist = state.withinDist;
      this.splatRecords = new SharedColumn(
        views,
        state.splatRecords,
        Float32Array,
      );
      this.splatSh = (state.splatSh ?? []).map(
        (directory) => new SharedColumn(views, directory, Uint16Array),
      );
    }
    if (state.source) {
      const Type = TYPES[state.type];
      this.source = new SharedColumn(views, state.source, Type);
      this.output = new SharedColumn(views, state.output, Type);
    }
  }

  // Claims chunks of the round `gen` until none are left.
  work(gen, one = false) {
    const control = this.control;
    for (;;) {
      if (cancellationCode(this.cancelled)) return;
      const next = Atomics.load(control, NEXT);
      if (next >>> 16 !== (gen & 0x7fff)) return;
      const start = next & 0xffff;
      if (start >= Atomics.load(control, COUNT)) return;
      const size = Atomics.load(control, SIZE);
      if (Atomics.compareExchange(control, NEXT, next, next + size) !== next)
        continue;
      const count = Atomics.load(control, COUNT);
      const end = Math.min(start + size, count);
      const job = Atomics.load(control, JOB);
      this.views.job = gen;
      if (job === SEARCH_AHEAD) {
        this.lookup.concurrent = true;
        for (let t = start; t < end; t++) this.results[t] = this.search(t);
        Atomics.store(this.readyChunks, start, gen);
        Atomics.notify(this.readyChunks, start, 1);
      } else if (job === SEARCH_SORTED) {
        this.lookup.concurrent = false;
        for (let i = start; i < end; i++) {
          const t = this.searchOrder[i];
          this.results[t] = this.search(t);
        }
      } else if (job === BLEND)
        this.blend(start, end, Atomics.load(control, DIMS));
      else if (job === COPY) this.copy(start, end);
      else if (job === ENTER || job === ENTER_GATHERED)
        this.enter(start, end, job === ENTER_GATHERED);
      else {
        const base = Atomics.load(control, BASE) >>> 0;
        for (let i = start; i < end; i++)
          this.results[i] = this.check(base + i);
      }
      // Before the chunk counts as done, so the main thread finds it.
      if (this.parts.bytesRead) {
        Atomics.add(this.read, 0, BigInt(this.parts.bytesRead));
        this.parts.bytesRead = 0;
      }
      if (Atomics.add(control, DONE, end - start) + end - start === count)
        Atomics.notify(control, DONE);
      if (one) return true;
    }
  }

  check(index) {
    const { splatRecords: records, merged: record } = this;
    records.missed = false;
    const values = records.page(index * 16);
    const offset = records.offset(index * 16);
    if (records.missed) return LATER;
    for (let d = 0; d < 16; d++) record[d] = values[offset + d];
    refresh(record);
    values[offset + 14] = record[14];
    values[offset + 15] = record[15];
    if (!validRecord(record)) return INVALID;
    for (let band = 0; band < this.splatSh.length; band++) {
      const dims = SH_DIMS[band];
      const column = this.splatSh[band];
      column.missed = false;
      const row = column.page(index * dims);
      const at = column.offset(index * dims);
      if (column.missed || ((index * dims) & column.mask) > column.items - dims)
        return LATER;
      for (let d = 0; d < dims; d++)
        if (!Number.isFinite(HALF[row[at + d]])) return INVALID;
    }
    return filterRecord(record, this.withinDist);
  }

  enter(start, end, gathered) {
    const { splatRecords: column, nodes, results, merged: record } = this;
    for (let i = start; i < end; i++) {
      let values = this.records;
      let offset = i * 16;
      if (!gathered) {
        const index = nodes[i] * 16;
        column.missed = false;
        values = column.page(index);
        offset = column.offset(index);
        if (column.missed) {
          results[i] = LATER;
          continue;
        }
      }
      for (let d = 0; d < 16; d++) record[d] = values[offset + d];
      writeEntry(
        this.records,
        this.recordWords,
        i * 16,
        nodes[i],
        this.similarities.terms(record, this.tuple),
        record[15] * record[3],
      );
      results[i] = 0;
    }
  }

  copy(from, to) {
    const { source, output, nodes, later, control } = this;
    const stride = Atomics.load(control, STRIDE);
    const base = Atomics.load(control, BASE) >>> 0;
    const start = Atomics.load(control, START) >>> 0;
    const end = Atomics.load(control, END) >>> 0;
    const last = source.items - stride;
    for (let i = from; i < to; i++) {
      later[i] = 0;
      const target = nodes[i] - 1;
      if (target < start || target >= end) continue;
      const s = (base + i) * stride;
      const t = target * stride;
      source.missed = false;
      output.missed = false;
      const values = source.page(s);
      const offset = source.offset(s);
      const out = output.page(t);
      const at = output.offset(t);
      if (
        source.missed ||
        output.missed ||
        (s & source.mask) > last ||
        (t & output.mask) > last
      ) {
        later[i] = 1;
        continue;
      }
      for (let d = 0; d < stride; d++) out[at + d] = values[offset + d];
    }
  }

  blend(start, end, dims) {
    const { column, nodes, entries, blends, later, blended, results } = this;
    const last = column.items - dims;
    for (let i = start; i < end; i++) {
      if (later[i]) continue;
      const a = nodes[i] * dims;
      const b = entries[i] * dims;
      column.missed = false;
      const left = column.page(a);
      const l = column.offset(a);
      const right = column.page(b);
      const r = column.offset(b);
      // A row across two pages is left to the main thread.
      if (
        column.missed ||
        (a & column.mask) > last ||
        (b & column.mask) > last
      ) {
        results[i] = MISS;
        continue;
      }
      results[i] = 0;
      const w = blends[i * 2];
      const v = blends[i * 2 + 1];
      for (let d = 0; d < dims; d++)
        blended[i * dims + d] = halfBits(
          HALF[left[l + d]] * w + HALF[right[r + d]] * v,
        );
    }
  }

  search(t) {
    try {
      return this.predict(t);
    } catch (error) {
      if (error === DISK_PAGE) return MISS;
      throw error;
    }
  }

  predict(t) {
    const { lookup, query, other, merged } = this;
    lookup.read(this.entries[t], query);
    const best = lookup.find(query, this.entries[t]);
    this.metrics[t] = lookup.metric;
    this.queries.set(query, t * 14);
    if (best === NONE) return best;
    this.partners[t] = lookup.read(best, other);
    try {
      this.merger.run(query, other, query[13], other[13], merged);
    } catch {
      // The main thread merges again and reports the error.
      return MISS;
    }
    this.records.set(merged, t * 16);
    if (merged[14] <= lookup.step) {
      // A slot above u32 is looked up again when committing the merge.
      this.hints[t] = Math.min(NONE, hint(lookup, merged, query, other));
      this.terms.set(this.similarities.terms(merged, this.tuple), t * 13);
    }
    this.blends[t * 2] = this.merger.w;
    this.blends[t * 2 + 1] = this.merger.v;
    return best;
  }
}

// The CLI waits on atomics. Browser workers receive ordered state and round
// messages so their event loop can process structured clones.
export function lodTask(shared) {
  const task = new Task(shared);
  const { control } = task;
  return {
    generation: GEN,
    needsState: () => task.version < Atomics.load(control, VERSION),
    use: (state) => task.use(state),
    run(gen) {
      if (gen !== Atomics.load(control, GEN)) return;
      if (Atomics.load(control, JOB) === COLLECT) {
        collect();
        Atomics.add(control, COLLECTED, 1);
        Atomics.notify(control, COLLECTED);
      } else task.work(gen);
    },
  };
}

export function failLodTask(shared, error) {
  const { control, failure } = shared;
  const message = new TextEncoder().encode(String(error?.stack ?? error));
  const length = Math.min(message.length, failure.length - 1);
  failure.set(message.subarray(0, length));
  Atomics.store(control, FAILED, length + 1);
  Atomics.store(control, DONE, Atomics.load(control, COUNT));
  Atomics.notify(control, DONE);
  Atomics.add(control, COLLECTED, 1);
  Atomics.notify(control, COLLECTED);
}
