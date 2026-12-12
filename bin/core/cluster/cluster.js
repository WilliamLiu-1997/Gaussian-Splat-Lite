// SH codebook clustering adapted from MIT-licensed code. See THIRD_PARTY_LICENSES.md.
import { availableParallelism } from "#gsl/host";
import { Progress } from "../progress.js";
import { PagedArray } from "../storage/PagedArray.js";
import { PAGE_BYTES } from "../storage/spill.js";
import { WorkerGroup, clusterers } from "../workers.js";
import {
  BLOCK,
  FINAL_PROBES,
  JOB,
  Nearest,
  jobBuffers,
  valueAt,
} from "./nearest.js";

// Training reads SAMPLE_SHARE of the splats, and at least SAMPLES_PER_CODE
// per entry; larger models train on a sample by weight, and only the final
// assignment reads all. Entries start at evenly spaced training splats.
// With codebooks shrunk to keep 16 per entry at 5%, renders of Elevator and
// JunkShop came 5–14% closer to the uncompressed SH at 10% than at 5%; on
// C-NorthSouth (111M splats after LOD) clustering took about 185 s, not 170.
// On Elevator (3.9M splats after LOD), 64 per entry, here all splats, came
// 5.8% closer than 16 at full detail, with 41% fewer pixels off by more than
// 32 levels in LOD views, in 18 s instead of 6 s.
const SAMPLES_PER_CODE = 64;
const SAMPLE_SHARE = 0.1;
// Jobs per thread that are under way, at most: a thread labels one at a
// time, as many wait for the jobs before them, and as many are added to the
// entries' sums.
const WINDOW = 3;
// With at least GROUPED entries, each pass searches only part of them: the
// entries are clustered into groups, and each splat searches the entries of
// the groups with the nearest centers, TRAIN_PROBES of them in iterations
// and FINAL_PROBES in the final pass. There is a group for every
// GROUP_ENTRIES[0] entries up to GROUPS[0] groups, and more, up to
// GROUPS[1], only once each holds GROUP_ENTRIES[1]. Grouping takes
// GROUP_STEPS steps from evenly spaced entries, then one from the last
// pass's groups. On Elevator this fit the entries better than comparing all
// of them, as with few probes entries stay near their groups, in a
// twentieth of the time; the final pass gave 99% of splats their nearest
// entry. For 262144 entries, 2048 groups ended as close as 512 with half
// the final pass; for 4096 to 16384 entries, groups ended 1% closer than
// comparing all, in a fifth to a tenth of the time.
const GROUPED = 4096;
const GROUPS = [512, 2048];
const GROUP_ENTRIES = [32, 128];
const TRAIN_PROBES = 4;
const GROUP_STEPS = 4;
// An iteration finds each splat's groups anew only every SEARCH_EVERY-th
// time, and whenever a group is empty; the others search the groups found
// last. Few splats change their entry after the first iterations: on
// Elevator's SOG chunks this halved the iterations' time and ended as close.
const SEARCH_EVERY = 5;

// The groups that `count` entries are searched by, none for few entries.
const groupsOf = (count) =>
  count < GROUPED
    ? 0
    : Math.min(
        GROUPS[1],
        Math.max(
          Math.floor(count / GROUP_ENTRIES[1]),
          Math.min(GROUPS[0], Math.floor(count / GROUP_ENTRIES[0])),
        ),
      );

// Bytes of scratch memory that the kernel's search by `groups` groups needs.
export function scratchEstimator(module) {
  let kernel;
  return (dims, groups) => {
    if (!groups) return 0;
    kernel ??= new WebAssembly.Instance(module, {}).exports;
    return kernel.probed_scratch(JOB, dims, groups, FINAL_PROBES);
  };
}

// Bytes of a kernel instance's memory for `blocks` blocks of codes, with the
// module's own 1 MiB, and for the groups of a search by group, if any: each
// group may add a block, a u32 slot-to-code map, and `scratch` bytes for
// the search, and each splat of a job has its groups.
function kernelBytes(dims, blocks, groups, scratch) {
  const slots = (blocks + groups) * BLOCK;
  return (
    (slots + groups) * (dims + 1) * 4 +
    (groups ? slots * 4 + JOB * FINAL_PROBES * 4 : 0) +
    groups * 8 +
    scratch +
    JOB * (dims * 4 + 64 + 4) +
    1024 ** 2
  );
}

// Bytes of the arrays of the thread that clusters `count` entries: the
// entries with their sums and their layout for the kernel; for groups, the
// entries as points with their groups and the table that finds equal ones,
// the groups' means and sums, and the grouped layout with its order.
function ownBytes(dims, count, blocks, groups) {
  const slots = (blocks + groups) * BLOCK;
  return (
    count * (dims * 16 + 8) +
    (groups
      ? count * (dims * 4 + 2 + 17) +
        groups * dims * 16 +
        (slots + groups) * (dims + 1) * 4 +
        slots * 4
      : blocks * BLOCK * (dims + 1) * 4)
  );
}

// Spreads nearest-code jobs over worker threads, or runs them on this thread
// without any.
class Assigner extends WorkerGroup {
  constructor(module, dims, blocks, groups, entries, count) {
    super(
      count,
      { type: "cluster", module, dims, blocks, groups, entries },
      count ? undefined : new Nearest(module, dims, blocks, groups, entries),
      "SH clustering",
    );
    this.entries = entries.totals.length;
  }

  // Gives every thread the codes, or their groups, in a message of `type`;
  // workers copy them from shared memory.
  use(type, layout) {
    return this.broadcast({ type, ...layout });
  }

  // Labels codes with their nearest group centers for grouping, the codes
  // spread evenly over the threads.
  group(work) {
    const { threads } = this;
    const each = Math.ceil(work.count / threads.length);
    return Promise.all(
      threads.map((worker, t) => {
        const first = Math.min(t * each, work.count);
        const count = Math.min(each, work.count - first);
        return this.request(worker, { type: "group", ...work, first, count });
      }),
    );
  }

  // Runs `jobs` jobs, each from `read(index)`: a thread labels its splats,
  // and `consume` gets it in job order. With `sum`, the threads then add
  // the jobs' splats to the entries' sums, a job for each thread at a time:
  // every thread adds the splats of its share of the entries, so that an
  // entry adds its splats in their order with any number of threads.
  // `release` gets each job once its slot is free. No more than WINDOW jobs
  // per thread are under way: a slow job holds back the next instead of
  // letting finished ones pile up. A thread labels one job at a time, as a
  // job takes far longer than its messages, so a slow thread holds back
  // only that one. After a failure no more start.
  run(jobs, read, consume, release, sum) {
    const { threads, entries } = this;
    const busy = threads.map(() => false);
    const results = new Map();
    // The jobs read, consumed and released, and those consumed that wait to
    // be added.
    let next = 0;
    let consumed = 0;
    let released = 0;
    let waiting = [];
    let stopped = false;
    return new Promise((resolve, reject) => {
      const stop = (error) => {
        if (!stopped) reject(error);
        stopped = true;
      };
      const free = (job) => {
        released++;
        release(job);
      };
      const add = () => {
        const added = waiting;
        waiting = [];
        const message = {
          type: "sum",
          slots: added.map((job) => job.slot),
          counts: added.map((job) => job.count),
        };
        Promise.all(
          threads.map((worker, t) =>
            this.request(worker, {
              ...message,
              from: Math.floor((t * entries) / threads.length),
              to: Math.floor(((t + 1) * entries) / threads.length),
            }),
          ),
        ).then(() => {
          added.forEach(free);
          pump();
        }, stop);
      };
      const pump = () => {
        if (stopped) return;
        try {
          for (; results.has(consumed); consumed++) {
            const job = results.get(consumed);
            results.delete(consumed);
            consume(job);
            if (!sum) free(job);
            else if (waiting.push(job) === threads.length) add();
          }
          if (consumed === jobs && waiting.length) add();
          if (released === jobs) {
            stopped = true;
            resolve();
            return;
          }
          for (let t = 0; t < threads.length && next < jobs; t++) {
            if (busy[t]) continue;
            if (next - released >= WINDOW * threads.length) break;
            const job = read(next++);
            const { slot, count, pick, reuse } = job;
            busy[t] = true;
            this.request(threads[t], { slot, count, pick, reuse }).then(() => {
              busy[t] = false;
              results.set(job.index, job);
              pump();
            }, stop);
          }
        } catch (error) {
          stop(error);
        }
      };
      pump();
    });
  }
}

// Rows that fit in the cache, allowing a partial page per column. Repeated
// scans cache this prefix and bypass the rest to avoid evicting it.
export function fitting(bytes, row, columns) {
  const pages = Math.floor(bytes / PAGE_BYTES) - columns;
  return Math.max(0, Math.floor((pages * PAGE_BYTES) / row));
}

// What clustering uses of a PagedArray, in memory with room for `items`
// at first: for a thread that clusters without a workspace.
class MemoryArray {
  constructor(Type, items) {
    this.Type = Type;
    this.values = new Type(items);
    this.length = 0;
  }

  read(base, output, count = output.length) {
    output.set(this.values.subarray(base, base + count));
    return output;
  }

  scan(base, output, count) {
    return this.read(base, output, count);
  }

  write(base, values, count = values.length) {
    const end = base + count;
    if (end > this.values.length) {
      const grown = new this.Type(end + (end >> 3));
      grown.set(this.values.subarray(0, this.length));
      this.values = grown;
    }
    this.values.set(values.subarray(0, count), base);
    this.length = Math.max(this.length, end);
  }

  dispose() {
    this.values = undefined;
  }
}

// An array of about `items` items: paged in `workspace`, or in memory
// without one.
const array = (workspace, Type, items) =>
  workspace ? new PagedArray(workspace, Type) : new MemoryArray(Type, items);

// About `size` rows and weights sampled from other rows.
class Sample {
  constructor(workspace, dims, Type, size) {
    this.Type = Type;
    this.dims = dims;
    this.length = 0;
    this.kept = Number.POSITIVE_INFINITY;
    this.bits = array(workspace, Type, size * dims);
    this.weights = array(workspace, Float64Array, size);
  }

  keep(bytes) {
    this.kept = fitting(bytes, this.dims * this.Type.BYTES_PER_ELEMENT + 8, 2);
  }

  read(base, count, bits, weights) {
    this.bands(base, count, bits);
    this.weights.scan(base, weights, count, this.kept);
  }

  bands(base, count, bits) {
    const { dims, kept } = this;
    this.bits.scan(base * dims, bits, count * dims, kept * dims);
  }

  dispose() {
    this.bits.dispose();
    this.weights.dispose();
  }
}

// The histogram bucket of a weight: its top 16 bits in single precision,
// which order nonnegative values.
const float = new Float32Array(1);
const word = new Uint32Array(float.buffer);
function bucket(weight) {
  float[0] = weight;
  return word[0] >>> 16;
}

// Samples about `size` rows, each with probability min(1, weight / step):
// rows weighing at least the step stay with their weights, and the others
// are taken where the running total of their weights crosses each multiple
// of the step, weighing one step. The weighted means of the sample then
// estimate those of all rows, also when a few rows hold most of the weight,
// as coarse LOD splats do. The step that makes about `size` rows follows
// from a histogram of the weights. Without a workspace the sample stays in
// memory and no progress shows.
function sample(rows, size, workspace) {
  const { dims, length, Type } = rows;
  const result = new Sample(workspace, dims, Type, size);
  const bits = new Type(JOB * dims);
  const weights = new Float64Array(JOB);
  const picked = new Type(JOB * dims);
  const pickedWeights = new Float64Array(JOB);
  const progress =
    workspace && new Progress("Sampling SH for clustering", 2 * length);
  const counts = new Float64Array(32768);
  const sums = new Float64Array(32768);
  let total = 0;
  for (let base = 0; base < length; base += JOB) {
    const count = Math.min(JOB, length - base);
    rows.weigh(base, count, weights);
    for (let i = 0; i < count; i++) {
      const b = bucket(weights[i]);
      counts[b]++;
      sums[b] += weights[i];
      total += weights[i];
    }
    progress?.update(base + count);
  }
  // The expected count falls as the step grows; at total / size it is at
  // most `size`.
  const expected = (step) => {
    let sum = 0;
    for (let b = 0; b < counts.length; b++)
      if (counts[b])
        sum += sums[b] >= step * counts[b] ? counts[b] : sums[b] / step;
    return sum;
  };
  let low = 0;
  let step = total / size;
  for (let i = 0; i < 64; i++) {
    const middle = (low + step) / 2;
    if (expected(middle) > size) low = middle;
    else step = middle;
  }
  let light = 0;
  let next = step / 2;
  for (let base = 0; base < length; base += JOB) {
    const count = Math.min(JOB, length - base);
    rows.read(base, count, bits, weights);
    let n = 0;
    for (let i = 0; i < count; i++) {
      let w = weights[i];
      if (w < step) {
        light += w;
        if (light <= next) continue;
        next += step;
        w = step;
      }
      for (let d = 0; d < dims; d++) picked[n * dims + d] = bits[i * dims + d];
      pickedWeights[n++] = w;
    }
    result.bits.write(result.length * dims, picked, n * dims);
    result.weights.write(result.length, pickedWeights, n);
    result.length += n;
    progress?.update(length + base + count);
  }
  progress?.finish(`${result.length} of ${length} splats`);
  return result;
}

// Writes `codes` relative to `center` in the kernel's blocks of 8 and their
// squared lengths: position i holds code order[i]. Positions without a
// code, negative or past `order`, stay infinitely far.
function layout(codes, order, dims, center, blocks, norms) {
  norms.fill(Number.POSITIVE_INFINITY);
  for (let i = 0; i < order.length; i++) {
    const c = order[i];
    if (c < 0) continue;
    const block = Math.floor(i / BLOCK) * dims * BLOCK + (i % BLOCK);
    let norm = 0;
    for (let d = 0; d < dims; d++) {
      const value = Math.fround(codes[c * dims + d] - center[d]);
      blocks[block + d * BLOCK] = value;
      norm += value * value;
    }
    norms[i] = norm;
  }
}

const shared = (Type, items) =>
  new Type(new SharedArrayBuffer(items * Type.BYTES_PER_ELEMENT));
const identity = (count) => Int32Array.from({ length: count }, (_, i) => i);

// Marks the codes that equal an earlier one in `marks`, with `table` to
// find them: room for two slots a code, a power of two.
function markRepeats(codes, count, dims, marks, table) {
  const words = new Uint32Array(
    codes.buffer,
    codes.byteOffset,
    codes.length * 2,
  );
  const size = dims * 2;
  const mask = table.length - 1;
  table.fill(-1);
  for (let c = 0; c < count; c++) {
    const first = c * size;
    let hash = 0;
    for (let w = first; w < first + size; w++)
      hash = Math.imul(hash, 0x01000193) ^ words[w];
    hash ^= hash >>> 15;
    marks[c] = 0;
    for (let slot = hash & mask; ; slot = (slot + 1) & mask) {
      const other = table[slot];
      if (other < 0) {
        table[slot] = c;
        break;
      }
      let w = 0;
      while (w < size && words[other * size + w] === words[first + w]) w++;
      if (w === size) {
        marks[c] = 1;
        break;
      }
    }
  }
}

// Groups codes for searches by group: k-means without weights, first from
// evenly spaced codes, then one step from the last groups, as codes move
// little between passes. Each step labels the codes with their nearest
// centers on the threads, then moves the centers to the means of their
// groups. Lays the codes out by group: the codes of each group fill whole
// blocks, and `order` maps positions to codes. Empty groups have infinitely
// far centers. Of codes that are equal, only the first is laid out: it wins
// every tie, so the others cannot be a splat's nearest. Splats whose SH are
// all alike, such as all zero, start as so many equal codes in one group,
// which every splat would otherwise compare.
class Grouper {
  constructor(count, dims, center, groups) {
    const blocks = Math.ceil(groups / BLOCK);
    this.count = count;
    this.dims = dims;
    this.center = center;
    this.groups = groups;
    // The codes relative to the center, as points, and their groups.
    this.points = shared(Float32Array, count * dims);
    this.labels = shared(Uint16Array, count);
    this.repeated = new Uint8Array(count);
    this.table = new Int32Array(2 ** Math.ceil(Math.log2(count * 2)));
    // Whether the last step left every center where it was: the same codes
    // then get the same groups again.
    this.still = false;
    this.means = undefined;
    this.sums = new Float64Array(groups * dims);
    this.sizes = new Uint32Array(groups);
    this.identity = identity(groups);
    // Each group adds at most a block of fillers.
    const slots = (Math.ceil(count / BLOCK) + groups) * BLOCK;
    // The layout that every pass sends the threads, made anew in place: the
    // threads read it only during the passes, between which it changes.
    this.layout = {
      codes: shared(Float32Array, slots * dims),
      norms: shared(Float32Array, slots),
      centers: shared(Float32Array, blocks * BLOCK * dims),
      centerNorms: shared(Float32Array, blocks * BLOCK),
      center,
    };
    this.order = shared(Int32Array, slots);
    this.starts = new Uint32Array(groups);
    this.blocks = new Uint32Array(groups);
    this.filled = new Uint32Array(groups);
    this.nonempty = new Int32Array(groups);
  }

  // Groups `codes` on the threads of `assigner` and returns their layout,
  // and whether every group has codes.
  async group(codes, assigner) {
    const { count, dims, center, groups, points, labels, sums, sizes } = this;
    const result = this.layout;
    for (let c = 0; c < count; c++)
      for (let d = 0; d < dims; d++)
        points[c * dims + d] = codes[c * dims + d] - center[d];
    const steps = this.means ? 1 : GROUP_STEPS;
    if (!this.means) {
      this.means = new Float64Array(groups * dims);
      for (let g = 0; g < groups; g++) {
        const c = Math.floor((g * count) / groups);
        this.means.set(codes.subarray(c * dims, (c + 1) * dims), g * dims);
      }
    }
    const { means } = this;
    for (let step = 0; step < steps; step++) {
      layout(
        means,
        this.identity,
        dims,
        center,
        result.centers,
        result.centerNorms,
      );
      await assigner.group({
        points,
        centers: result.centers,
        norms: result.centerNorms,
        labels,
        count,
      });
      sums.fill(0);
      sizes.fill(0);
      for (let c = 0; c < count; c++) {
        const g = labels[c];
        sizes[g]++;
        for (let d = 0; d < dims; d++)
          sums[g * dims + d] += codes[c * dims + d];
      }
      this.still = true;
      for (let g = 0; g < groups; g++)
        if (sizes[g])
          for (let d = 0; d < dims; d++) {
            const mean = sums[g * dims + d] / sizes[g];
            if (mean !== means[g * dims + d]) this.still = false;
            means[g * dims + d] = mean;
          }
    }
    // Equal codes have the same group; the first of them is searched.
    const { repeated } = this;
    markRepeats(codes, count, dims, repeated, this.table);
    sizes.fill(0);
    for (let c = 0; c < count; c++) if (!repeated[c]) sizes[labels[c]]++;
    const { starts, blocks, filled, nonempty } = this;
    let slots = 0;
    for (let g = 0; g < groups; g++) {
      starts[g] = slots / BLOCK;
      blocks[g] = Math.ceil(sizes[g] / BLOCK);
      slots += blocks[g] * BLOCK;
    }
    const order = this.order.subarray(0, slots).fill(-1);
    filled.fill(0);
    for (let c = 0; c < count; c++) {
      if (repeated[c]) continue;
      const g = labels[c];
      order[starts[g] * BLOCK + filled[g]++] = c;
    }
    layout(codes, order, dims, center, result.codes, result.norms);
    for (let g = 0; g < groups; g++) nonempty[g] = sizes[g] ? g : -1;
    layout(means, nonempty, dims, center, result.centers, result.centerNorms);
    return {
      full: !nonempty.includes(-1),
      layout: {
        ...result,
        starts,
        sizes: blocks,
        // Unfilled positions stay -1; their infinite norms exclude them.
        order,
      },
    };
  }
}

// The rows that train `count` entries of `length` rows, at most.
const trainingRows = (length, count) =>
  Math.max(count * SAMPLES_PER_CODE, Math.round(length * SAMPLE_SHARE));

// Bytes at most that clusterRows() takes without a workspace for `length`
// rows of `dims` coefficients and `count` entries. Chunks of the same SH
// degree share one kernel for estimating scratch across all candidate chunks.
export function clusterBytes(scratch, length, dims, count) {
  const blocks = Math.ceil(count / BLOCK);
  const groups = groupsOf(count);
  const samples = trainingRows(length, count);
  return (
    kernelBytes(dims, blocks, groups, scratch(dims, groups)) +
    WINDOW * JOB * (dims * 4 + 4 + 8 + TRAIN_PROBES * 2) +
    ownBytes(dims, count, blocks, groups) +
    length * 4 +
    Math.min(length, samples) * TRAIN_PROBES * 2 +
    (samples < length ? samples * (dims * 4 + 8) : 0)
  );
}

// Clusters the rows of `all` into `count` entries as clusterSh() describes.
// With a workspace, worker threads search, arrays are paged and progress
// shows. Without one this thread does everything in memory, as a thread
// that clusters one of many sets of rows does; clusterBytes() is its memory.
// Every job polls `check` for cancellation, also while it reads a sample.
export async function clusterRows(
  all,
  workspace,
  iterations,
  module,
  count,
  check = () => workspace.check(),
) {
  const { dims, length, Type } = all;
  const rowBytes = dims * Type.BYTES_PER_ELEMENT;
  const samples = trainingRows(length, count);
  const sampled = length > samples;
  const training = sampled ? sample(all, samples, workspace) : all;
  const LabelArray = count <= 65536 ? Uint16Array : Uint32Array;
  const labelBytes = LabelArray.BYTES_PER_ELEMENT;
  const labels = array(workspace, LabelArray, length);
  let picks;
  let assigner;
  try {
    const blocks = Math.ceil(count / BLOCK);
    const groups = groupsOf(count);
    // The groups that each training splat searches, kept between iterations.
    const pickBytes = groups ? TRAIN_PROBES * 2 : 0;
    if (groups)
      picks = array(workspace, Uint16Array, training.length * TRAIN_PROBES);
    // Jobs are small enough for every thread to take several.
    const parts = workspace ? availableParallelism() * 8 : 1;
    const size = Math.max(
      4,
      Math.min(JOB, Math.ceil(training.length / parts / 4) * 4),
    );
    let threads = 0;
    if (workspace) {
      // Each thread's kernel and the buffers of its jobs: half bits, labels,
      // weights and groups of their rows.
      const bytes =
        kernelBytes(
          dims,
          blocks,
          groups,
          scratchEstimator(module)(dims, groups),
        ) +
        WINDOW * size * (rowBytes + labelBytes + 8 + pickBytes);
      // This thread's arrays. Its own kernel and jobs are added below, only
      // when there is no room for workers.
      const extra = ownBytes(dims, count, blocks, groups);
      // Reserve before allocating the codes and accumulators, so their
      // memory is not already in the RSS measurement that clusterers() adds
      // to. Without a workspace the caller has planned the memory; see
      // clusterBytes().
      threads = clusterers(
        workspace,
        bytes,
        extra,
        Math.ceil(training.length / size),
        extra + bytes,
      );
    }
    // Measure worker growth between passes: bypass reads do not allocate
    // pages or trigger measurements. Leave room for the splats' groups, and
    // for labels when the final pass shares the training cache.
    const reserved =
      Math.ceil((training.length * pickBytes) / PAGE_BYTES) +
      (sampled ? 0 : Math.ceil((length * labelBytes) / PAGE_BYTES));
    const keep = () => {
      if (!workspace) return;
      workspace.adjust();
      training.keep(workspace.capacity - reserved * PAGE_BYTES);
    };
    keep();
    const codes = new Float64Array(count * dims);
    // The threads add to the sums, each to those of its share of the
    // entries, and read and write the jobs' splats in their slots.
    const sums = shared(Float64Array, count * dims);
    const totals = shared(Float64Array, count);
    const slots = WINDOW * Math.max(1, threads);
    const jobs = {
      buffer: new SharedArrayBuffer(
        slots * size * (rowBytes + labelBytes + 8 + pickBytes),
      ),
      slots,
      size,
      dims,
      halves: Type === Uint16Array,
      wide: LabelArray === Uint32Array,
      probes: groups ? TRAIN_PROBES : 0,
    };
    const bits = new Type(dims);
    // Read seeds past the cached prefix directly, preserving training rows.
    for (let c = 0; c < count; c++) {
      // Spark computes the seed rows in single precision.
      const row = Math.floor(
        Math.fround(Math.fround(c / count) * Math.fround(training.length)),
      );
      training.bands(Math.min(row, training.length - 1), 1, bits);
      for (let d = 0; d < dims; d++) codes[c * dims + d] = valueAt(bits, d);
    }
    // Points and codes are taken relative to the seeds' mean: the expanded
    // distances then round with the spread of the coefficients, not their
    // offset from zero.
    const center = new Float64Array(dims);
    for (let c = 0; c < count; c++)
      for (let d = 0; d < dims; d++) center[d] += codes[c * dims + d];
    for (let d = 0; d < dims; d++) center[d] /= count;
    assigner = new Assigner(
      module,
      dims,
      blocks,
      groups,
      { jobs, sums, totals },
      threads,
    );
    const grouper = groups && new Grouper(count, dims, center, groups);
    const order = !groups && identity(count);
    const blocked = !groups && shared(Float32Array, blocks * BLOCK * dims);
    const norms = !groups && shared(Float32Array, blocks * BLOCK);
    // The jobs whose slots are free.
    const free = jobBuffers(jobs);
    for (let pass = 0; pass <= iterations; pass++) {
      const last = pass === iterations;
      const rows = last ? all : training;
      // Whether the splats search the groups that an earlier iteration found:
      // each of those has codes when every group has.
      let reuse = false;
      if (grouper) {
        const { full, layout: grouped } = await grouper.group(codes, assigner);
        reuse = !last && full && pass % SEARCH_EVERY !== 0;
        await assigner.use("groups", {
          ...grouped,
          probes: last ? FINAL_PROBES : TRAIN_PROBES,
        });
      } else {
        layout(codes, order, dims, center, blocked, norms);
        await assigner.use("codes", { codes: blocked, norms, center });
      }
      keep();
      if (!last) {
        sums.fill(0);
        totals.fill(0);
      }
      const take = (index) => {
        check();
        const job = free.pop();
        job.index = index;
        job.base = index * size;
        job.count = Math.min(size, rows.length - job.base);
        // The final pass weighs its splats only for the distance that its
        // progress shows.
        if (last && !workspace) rows.bands(job.base, job.count, job.bits);
        else rows.read(job.base, job.count, job.bits, job.weights);
        // The final pass searches more groups than the iterations keep.
        job.pick = Boolean(picks) && !last;
        job.reuse = reuse;
        if (reuse)
          picks.read(
            job.base * TRAIN_PROBES,
            job.picks,
            job.count * TRAIN_PROBES,
          );
        return job;
      };
      // The distance shows with the final pass's progress only: summing it
      // in every pass held this thread up.
      let total = 0;
      let distance = 0;
      const progress =
        workspace &&
        new Progress(
          `Clustering SH ${pass + 1}/${iterations + 1}`,
          rows.length,
        );
      if (progress)
        progress.phasePercent = (percent) =>
          (pass * 100 + percent) / (iterations + 1);
      const consume = (done) => {
        const { bits, weights, labels: nearest } = done;
        if (last) {
          labels.write(done.base, nearest, done.count);
          for (let i = 0; progress && i < done.count; i++) {
            const at = nearest[i] * dims;
            let squared = 0;
            for (let d = 0; d < dims; d++) {
              const offset = valueAt(bits, i * dims + d) - codes[at + d];
              squared += offset * offset;
            }
            total += weights[i];
            distance += weights[i] * squared;
          }
        } else if (done.pick && !reuse)
          picks.write(
            done.base * TRAIN_PROBES,
            done.picks,
            done.count * TRAIN_PROBES,
          );
        progress?.update(done.base + done.count);
      };
      await assigner.run(
        Math.ceil(rows.length / size),
        take,
        consume,
        (job) => free.push(job),
        !last,
      );
      progress?.finish(
        last
          ? `mean squared distance ${(distance / total).toExponential(3)}`
          : "",
      );
      if (last) break;
      let moved = false;
      for (let c = 0; c < count; c++)
        if (totals[c] > 0)
          for (let d = 0; d < dims; d++) {
            const value = sums[c * dims + d] / totals[c];
            if (value !== codes[c * dims + d]) moved = true;
            codes[c * dims + d] = value;
          }
      // An iteration that searched anew, with settled groups, and moved no
      // entry would find the same again: the others are skipped. Splats
      // whose SH are all alike end here after the first.
      if (!moved && !reuse && (!grouper || grouper.still))
        pass = iterations - 1;
    }
    return { count, dims, codes, labels };
  } catch (error) {
    labels.dispose();
    throw error;
  } finally {
    await assigner?.close();
    picks?.dispose();
    if (sampled) training.dispose();
  }
}
