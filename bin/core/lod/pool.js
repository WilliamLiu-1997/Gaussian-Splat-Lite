import { createThread, wakePool } from "#gsl/threads";
import { HALF, halfBits } from "../math.js";
import { PAGE_BYTES } from "../storage/spill.js";
import { MAIN_BYTES, WORKER_BYTES, YOUNG_MB, threads } from "../workers.js";
import { RAD_SH_DIMS } from "./records.js";
import {
  BASE,
  BLEND,
  CHECK,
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
  ROUND,
  SEARCH_AHEAD,
  SEARCH_SORTED,
  SIZE,
  SKIP_BLEND,
  START,
  STRIDE,
  VERSION,
} from "./round.js";
import { Task } from "./task.js";

// Minimum input size for starting additional LOD workers.
const MIN_WORKER_SPLATS = 65536;
// RAD blends a full round up to SH3. SOG blends at most 4096 rows, even at SH4.
const BLEND_VALUES = ROUND * RAD_SH_DIMS.at(-1);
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
      type: "lod",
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
      blended: shared(Uint16Array, BLEND_VALUES),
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
