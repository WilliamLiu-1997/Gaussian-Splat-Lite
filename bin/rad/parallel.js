import { availableParallelism, workerOverhead } from "#gsl/host";
import { createThread, wakePool } from "#gsl/threads";
import { cancellationCode } from "../run-state.js";
import { Lookup, NONE, writeEntry } from "./grid.js";
import { HALF, halfBits } from "./math.js";
import { PAGE_BYTES, Parts } from "./spill.js";
import {
  INVALID,
  LATER,
  Merger,
  SH_DIMS,
  Similarities,
  filterRecord,
  refresh,
  validRecord,
} from "./splats.js";
import { ArenaViews, DISK_PAGE, SharedColumn, collect } from "./storage.js";

// A search to run on the committing thread.
export const MISS = 0xfffffffe;
// In a blend round, later is 0 for worker rows, 1 for dependencies, or SKIP_BLEND.
export const SKIP_BLEND = 2;
// The most searches in one round.
export const ROUND = 32768;
// Minimum input size for starting additional LOD workers.
const MIN_WORKER_SPLATS = 65536;
// Control words.
const GEN = 0;
const NEXT = 1;
const COUNT = 2;
const DONE = 3;
const VERSION = 4;
const JOB = 5;
const SIZE = 6;
const DIMS = 7;
// The length + 1 of a failed worker's error message in `failure`.
const FAILED = 8;
// Row stride and unsigned row ranges carried in the signed control buffer.
const STRIDE = 10;
const BASE = 11;
const START = 12;
const END = 13;
// The workers that have collected the views of released arenas.
const COLLECTED = 14;
// Jobs.
const SEARCH_AHEAD = 0;
const BLEND = 1;
const COPY = 2;
const CHECK = 3;
const COLLECT = 4;
const ENTER = 5;
const SEARCH_SORTED = 6;
const ENTER_GATHERED = 7;
const TYPES = { Float32Array, Float64Array, Uint16Array, Uint32Array };
const MAX_DIMS = SH_DIMS[SH_DIMS.length - 1];

// Thread overhead with a YOUNG_MB young generation. LOD workers also
// cache 3 MiB of parts read from files.
const THREAD_BYTES = Math.max(21 * 1024 ** 2, workerOverhead);
const WORKER_BYTES = THREAD_BYTES + 3 * 1024 ** 2;
const MAIN_BYTES = 64 * 1024 ** 2;
// What an SH clustering worker thread takes besides its kernel and jobs,
// with a full young generation, and the cache that clustering keeps: it
// reads rows in order. A clustering thread measured 6 to 8 MiB on Linux
// and macOS.
const CLUSTER_BYTES = Math.max(16 * 1024 ** 2, workerOverhead);
const STREAM_BYTES = 64 * 1024 ** 2;
export const YOUNG_MB = 8;

// Worker threads with `bytes` each: one for every other core, using at most
// `share` of the budget and half the room left besides `extra`, as measured
// now. Between the threads' searches this thread commits the merges, so
// more threads gain ever less: 14 instead of 8 took a quarter off the
// searches of a 12M-splat model, 4% of its conversion.
function threads(workspace, bytes, extra, share) {
  workspace.settle();
  return Math.max(
    0,
    Math.min(
      availableParallelism() - 1,
      Math.floor((workspace.budget * share) / bytes),
      Math.floor((workspace.room - extra) / 2 / bytes),
    ),
  );
}

// Each encoder takes `active` bytes for its chunk. The rest depends on how
// many chunks can be queued behind the workers.
export function encoders(workspace, chunks, active, extraBytes) {
  const worker = THREAD_BYTES + active;
  let count = Math.min(chunks - 1, threads(workspace, worker, 0, 1 / 4));
  while (count && count * worker * 2 + extraBytes(count) > workspace.room)
    count--;
  workspace.expect((count ? count * worker : active) + extraBytes(count));
  return count;
}

// How many worker threads that only compute fit, at most `jobs`: each takes
// `bytes` besides the thread itself, and this thread `extra` bytes. They may
// use every other core and all the room but a small cache.
export function computers(workspace, bytes, extra, jobs) {
  workspace.settle();
  return Math.max(
    0,
    Math.min(
      availableParallelism() - 1,
      jobs,
      Math.floor(
        (workspace.room - extra - STREAM_BYTES) / (CLUSTER_BYTES + bytes),
      ),
    ),
  );
}

// Reserve for the chosen workers, or for local processing if none fit.
export function clusterers(workspace, bytes, extra, jobs, local) {
  const count = computers(workspace, bytes, extra, jobs);
  workspace.expect(count ? count * (CLUSTER_BYTES + bytes) + extra : local);
  return count;
}

// Answers a worker's requests in their order, and fails its pending and
// later requests once it fails or ends. Kept out of WorkerGroup's
// constructor: the error made when a worker ends keeps the functions that
// made it, and with them all that they can see. Within the constructor that
// was the worker data, so large shared arrays stayed in memory after their
// threads had ended, until the worker itself was collected.
function watch(worker, name) {
  worker.waiting = [];
  worker.on("message", (result) => worker.waiting.shift().resolve(result));
  const fail = (error) => {
    worker.failed ??= error;
    for (const job of worker.waiting.splice(0)) job.reject(worker.failed);
  };
  worker.on("error", fail);
  worker.on("exit", (code) =>
    fail(new Error(`${name} worker exited (${code})`)),
  );
  return worker;
}

// Ordered request/reply workers for clustering and encoding. Their callers
// schedule the jobs and close the workers; without workers, requests use the
// local handler. Keep workers referenced so exit events can reject requests.
export class WorkerGroup {
  constructor(count, workerData, local, name, oldMb = 64) {
    this.local = local;
    this.workers = Array.from({ length: count }, () =>
      watch(
        createThread({
          workerData,
          resourceLimits: {
            maxOldGenerationSizeMb: oldMb,
            maxYoungGenerationSizeMb: YOUNG_MB,
          },
        }),
        name,
      ),
    );
  }

  get threads() {
    return this.workers.length ? this.workers : [undefined];
  }

  request(worker, message, transfer = []) {
    if (!worker) return Promise.resolve(this.local.handle(message));
    if (worker.failed) return Promise.reject(worker.failed);
    return new Promise((resolve, reject) => {
      worker.waiting.push({ resolve, reject });
      worker.postMessage(message, transfer);
    });
  }

  broadcast(message) {
    return Promise.all(
      this.threads.map((worker) => this.request(worker, message)),
    );
  }

  // Resolves once the workers have stopped and their memory is free.
  close() {
    return Promise.all(this.workers.map((worker) => worker.terminate()));
  }
}

const shared = (Type, size) =>
  new Type(new SharedArrayBuffer(size * Type.BYTES_PER_ELEMENT));

// Whether a state value is unchanged; lists of directories compare by item.
const same = (a, b) =>
  a === b ||
  (Array.isArray(a) &&
    Array.isArray(b) &&
    a.length === b.length &&
    a.every((value, i) => value === b[i]));

// Runs jobs over the pages of shared PagedArrays in worker threads, with the
// main thread taking part: the searches and merges of a round of LOD merges,
// which the main thread then commits in order (see mergeLevels()), SH
// blending, column permutations and the checks of decoded splats. Searches
// can also read spilled grid pages through their private caches.
export class Pool {
  constructor(workspace, splats) {
    this.workspace = workspace;
    // Once the LOD grid's entries, 64 bytes a splat, exceed three times the
    // budget, reads of pages dominate: the system serves no more of them
    // with more threads, and fewer threads leave more room for the cache.
    // The threads' share of the budget falls from 15% in proportion, to
    // half of it at twice that, below which it saves little.
    const share = Math.max(
      0.075,
      Math.min(0.15, (0.45 * workspace.budget) / (splats * 64)),
    );
    const count =
      splats < MIN_WORKER_SPLATS
        ? 0
        : threads(workspace, WORKER_BYTES, MAIN_BYTES, share);
    this.shared = {
      cancelled: workspace.cancelled,
      control: shared(Int32Array, 16),
      // Generation of each published search chunk, indexed by its first row.
      readyChunks: shared(Int32Array, ROUND),
      // Bytes that threads read from files, for Workspace.readBytes.
      read: new BigInt64Array(new SharedArrayBuffer(8)),
      diskVersions: shared(Float64Array, 3),
      failure: shared(Uint8Array, 1024),
      // Each search's splat and its entry.
      nodes: shared(Uint32Array, ROUND),
      entries: shared(Uint32Array, ROUND),
      searchOrder: shared(Uint16Array, ROUND),
      // Its candidate's entry, NONE or MISS; unless a MISS, the splat's
      // terms and weight and its candidate's node, the merged record and its
      // Similarities terms and the blend weights.
      results: shared(Uint32Array, ROUND),
      // Its score; see Lookup.find().
      metrics: shared(Float64Array, ROUND),
      queries: shared(Float64Array, ROUND * 14),
      partners: shared(Uint32Array, ROUND),
      // The slot of the merged splat's cell if found, else NONE.
      hints: shared(Uint32Array, ROUND),
      records: shared(Float32Array, ROUND * 16),
      terms: shared(Float32Array, ROUND * 13),
      blends: shared(Float64Array, ROUND * 2),
      // SH blending, with the children in `nodes` and `entries` and their
      // weights in `blends`: whether the main thread blends a row, as a
      // child is in the same batch, and the blended rows.
      later: shared(Uint8Array, ROUND),
      blended: shared(Uint16Array, ROUND * MAX_DIMS),
    };
    // The records as words, for the entries of a grid; see enter().
    this.shared.recordWords = new Uint32Array(this.shared.records.buffer);
    Object.assign(this, this.shared);
    this.generation = 0;
    // The workspace version and the arrays last sent, and the messages sent.
    this.version = -1;
    this.state = {};
    this.sent = 0;
    this.task = new Task(this.shared);
    this.joinSearch = () => {
      this.finish(SEARCH_AHEAD, Atomics.load(this.control, COUNT));
      this.releaseSearch();
    };
    // What the threads and this thread may take, and the rest of the
    // process before the workers start; see reserve().
    this.reserved = count * WORKER_BYTES + MAIN_BYTES;
    workspace.expect(this.reserved);
    this.base = workspace.outside;
    this.decoderBase = undefined;
    this.workers = Array.from({ length: count }, () => {
      const worker = createThread({
        workerData: this.shared,
        resourceLimits: { maxYoungGenerationSizeMb: YOUNG_MB },
      });
      worker.unref();
      return worker;
    });
    workspace.collector = () => this.collect();
  }

  // Sends the workers the arrays a job reads, when they changed.
  share(state) {
    if (
      this.workspace.version === this.version &&
      Object.entries(state).every(([key, value]) =>
        same(this.state[key], value),
      )
    )
      return;
    this.version = this.workspace.version;
    Object.assign(this.state, state);
    // All arrays, so that no thread keeps views of released arenas.
    const message = {
      version: ++this.sent,
      arenas: this.workspace.arenas,
      generation: this.workspace.generation,
      ...this.state,
    };
    for (const worker of this.workers) worker.postMessage(message);
    this.task.use(message);
  }

  // Searches and merges for the first `count` nodes and entries, against the
  // grid. Returns whether this round has predictions to validate at commit.
  search(grid, count) {
    if (count < 128 || !this.workers.length) {
      this.results.fill(MISS, 0, count);
      return false;
    }
    const arrays = [grid.entries, grid.slots, grid.gone];
    for (let i = 0; i < arrays.length; i++)
      this.diskVersions[i] = arrays[i].spill?.version ?? 0;
    this.share({
      entries: grid.entries.directory,
      slots: grid.slots.directory,
      gone: grid.gone.directory,
      files: arrays.map((array) => array.spill?.files),
      capacity: grid.capacity,
      step: grid.step,
      origin: grid.origin,
    });
    let pages = Math.floor(this.workspace.capacity / PAGE_BYTES / 2);
    // Entries are written densely, so every nonresident page is on disk.
    const entryPages = grid.entries.pages.length;
    if (entryPages > pages && grid.entries.residentPages < entryPages) {
      // A u32 spatial entry and its 15-bit queue position fit exactly in a
      // double. Workers visit nearby pages and fill the original result slots.
      const keys = this.metrics.subarray(0, count);
      for (let i = 0; i < count; i++) keys[i] = this.entries[i] * ROUND + i;
      keys.sort();
      for (let i = 0; i < count; i++)
        this.searchOrder[i] = keys[i] & (ROUND - 1);
      const chunk = Math.ceil(count / ((this.workers.length + 1) * 4));
      this.run(SEARCH_SORTED, count, chunk);
      return true;
    }
    // Leave several chunks per thread, including in short rounds.
    const size = Math.max(
      4,
      Math.min(32, Math.floor(count / ((this.workers.length + 1) * 4))),
    );
    this.run(SEARCH_AHEAD, count, size);
    this.searchColumns = arrays;
    const slots = this.workspace.arenas.length * this.workspace.arenaPages;
    // Prefer the removal bitmap and hash slots before the larger entries.
    // Leave at least half the cache for the committing thread's working set.
    for (let i = arrays.length - 1; i >= 0; i--) {
      const array = arrays[i];
      array.readerSlots = slots;
      if (array.pages.length <= pages) {
        array.pinned[1] = array.pages.length;
        pages -= array.pages.length;
      }
    }
    this.workspace.finishSearch = this.joinSearch;
    this.chunkSize = size;
    return true;
  }

  releaseSearch() {
    if (!this.searchColumns) return;
    for (const column of this.searchColumns) {
      column.readerSlots = 0;
      column.pinned[1] = 0;
    }
    this.searchColumns = undefined;
    this.workspace.finishSearch = undefined;
  }

  // Workers blend resident children from earlier batches. Resolve misses and
  // same-batch dependencies in creation order before publishing the parents.
  blend(column, start, count, dims, rows) {
    this.share({ column: column.directory });
    Atomics.store(this.control, DIMS, dims);
    this.run(BLEND, count, 512);
    const { later, results, nodes, entries, blended, blends } = this;
    let first = 0;
    const write = (end) => {
      if (first < end)
        column.write(
          (start + first) * dims,
          blended.subarray(first * dims, end * dims),
        );
    };
    for (let i = 0; i < count; i++) {
      if (later[i] === SKIP_BLEND) {
        write(i);
        first = i + 1;
        continue;
      }
      // A worker blended rows it marked 0.
      if (!later[i] && results[i] === 0) continue;
      for (let c = 0; c < 2; c++) {
        const child = c ? entries[i] : nodes[i];
        if (child < start) column.read(child * dims, rows[c], dims);
        else
          for (let d = 0; d < dims; d++)
            rows[c][d] = blended[(child - start) * dims + d];
      }
      const w = blends[i * 2];
      const v = blends[i * 2 + 1];
      for (let d = 0; d < dims; d++)
        blended[i * dims + d] = halfBits(
          HALF[rows[0][d]] * w + HALF[rows[1][d]] * v,
        );
    }
    write(count);
  }

  // Copies `count` rows of `source` from row `base` to rows of `output` at
  // their targets + 1 in `nodes` when those lie in [start, end). Marks rows
  // across pages or not cached in `later`, for the main thread.
  copy(source, output, stride, count, base, start, end, words = false) {
    this.share({
      source: source.directory,
      output: output.directory,
      type: words ? "Uint32Array" : source.Type.name,
    });
    const control = this.control;
    Atomics.store(control, STRIDE, stride);
    Atomics.store(control, BASE, base);
    Atomics.store(control, START, start);
    Atomics.store(control, END, end);
    this.run(COPY, count, 1024);
  }

  // Refreshes, checks and optionally crops `count` splats from `base` in
  // place, storing their filter states in `results`; see Splats.retain().
  check(splats, base, count, withinDist) {
    this.share({
      splatRecords: splats.records.directory,
      splatSh: splats.sh
        .slice(0, splats.maxSh)
        .map((column) => column.directory),
      withinDist,
    });
    Atomics.store(this.control, BASE, base);
    this.run(CHECK, count, 1024);
  }

  // Writes the grid entries of the first `count` splats in `nodes` to
  // `records`, 16 words each. Gathered geometry already occupies those slots.
  // When reading the column directly, uncached rows are marked LATER.
  enter(splats, count, gathered = false) {
    this.share(
      gathered ? {} : { splatRecords: splats.records.share().directory },
    );
    this.run(gathered ? ENTER_GATHERED : ENTER, count, 1024);
  }

  // Makes the workers drop their views of arenas that the workspace
  // released, and collect them.
  collect() {
    this.share({});
    this.run(COLLECT, 0, 1);
  }

  // Waits until every thread runs, and measures the process after startup.
  ready() {
    if (!this.workers.length) return;
    this.collect();
    this.workspace.settle();
  }

  // Measured pool growth uses its original allowance. Decoder memory that
  // has grown since the pool started is separate, as are the `extra` bytes
  // the decoder is about to allocate.
  reserve(extra, memory) {
    this.decoderBase ??= memory;
    this.workspace.expect(
      extra,
      this.base + this.reserved + memory - this.decoderBase,
    );
  }

  // While the next chunk is in flight, help the workers with unclaimed rows.
  readyThrough(start, count) {
    if (!this.workspace.finishSearch) return count;
    for (;;) {
      const ready = Atomics.load(this.readyChunks, start);
      if (ready === this.generation) return start + this.chunkSize;
      this.workspace.check();
      if (!this.task.work(this.generation, true)) {
        if (Atomics.load(this.control, FAILED)) this.joinSearch();
        Atomics.wait(this.readyChunks, start, ready, 100);
      }
    }
  }

  run(job, count, size) {
    this.workspace.check();
    const gen = ++this.generation;
    const control = this.control;
    // Close the previous round before its workers can see the new count.
    Atomics.store(control, NEXT, (gen & 0x7fff) << 16);
    Atomics.store(control, JOB, job);
    Atomics.store(control, SIZE, size);
    Atomics.store(control, COUNT, count);
    Atomics.store(control, DONE, 0);
    Atomics.store(control, VERSION, this.sent);
    Atomics.store(control, COLLECTED, 0);
    Atomics.store(control, GEN, gen);
    wakePool(this.workers, control, GEN, gen, job === SEARCH_SORTED);
    if (job !== SEARCH_AHEAD) this.finish(job, count);
  }

  finish(job, count) {
    const control = this.control;
    this.task.work(this.generation);
    for (;;) {
      this.workspace.check();
      const done = Atomics.load(control, DONE);
      if (done >= count) break;
      Atomics.wait(control, DONE, done, 100);
    }
    this.workspace.readBytes += Number(Atomics.exchange(this.read, 0, 0n));
    while (job === COLLECT) {
      this.workspace.check();
      const collected = Atomics.load(control, COLLECTED);
      // A failed worker no longer answers; its error is thrown below.
      if (collected >= this.workers.length || Atomics.load(control, FAILED))
        break;
      Atomics.wait(control, COLLECTED, collected, 100);
    }
    const failed = Atomics.load(control, FAILED);
    if (failed)
      throw new Error(
        `LOD worker failed: ${new TextDecoder().decode(this.failure.slice(0, failed - 1))}`,
      );
  }

  // Stops the workers. Their views and the main thread's would keep arenas
  // that the workspace releases.
  async close() {
    Atomics.store(this.control, GEN, -1);
    Atomics.notify(this.control, GEN);
    await Promise.all(this.workers.map((worker) => worker.terminate()));
    this.releaseSearch();
    this.task = undefined;
    this.workspace.collector = undefined;
  }
}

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
class Task {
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
