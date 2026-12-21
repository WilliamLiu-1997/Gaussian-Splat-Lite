// SH codebook clustering adapted from MIT-licensed code. See THIRD_PARTY_LICENSES.md.
import { HALF } from "../math.js";

export function valueAt(values, index) {
  return values.BYTES_PER_ELEMENT === 2 ? HALF[values[index]] : values[index];
}

// Splats per job of a thread, each a call of the kernel. A search by group
// takes the splats of a group four at a time, so a call needs several for
// each group.
export const JOB = 4096;
// Codes per block of the kernel's layout.
export const BLOCK = 8;
export const FINAL_PROBES = 16;
// The buffers of `slots` jobs of up to `size` splats in the shared memory
// `buffer`: each job's weights, rows of `dims` values, labels and `probes`
// groups a splat. Every thread reads and writes a job's splats where they
// are, so jobs travel as the numbers of their slots.
export function jobBuffers({
  buffer,
  slots,
  size,
  dims,
  halves,
  wide,
  probes,
}) {
  const Type = halves ? Uint16Array : Float32Array;
  const LabelArray = wide ? Uint32Array : Uint16Array;
  let offset = 0;
  const take = (Type, items) => {
    const values = new Type(buffer, offset, items);
    offset += items * Type.BYTES_PER_ELEMENT;
    return values;
  };
  return Array.from({ length: slots }, (_, slot) => ({
    slot,
    weights: take(Float64Array, size),
    bits: take(Type, size * dims),
    labels: take(LabelArray, size),
    picks: take(Uint16Array, size * probes),
  }));
}

// A thread's instance of the kernel, with the codes in blocks of 8, their
// squared lengths, and room for a job's points, the kernel's state and the
// labels; with `groups`, also room for the grouped codes, the groups'
// centers and table, each point's groups, and the search's scratch memory.
// `entries` are the jobs' buffers and the entries' sums and total weights,
// all in shared memory.
export class Nearest {
  constructor(module, dims, blocks, groups, entries) {
    this.jobs = jobBuffers(entries.jobs);
    this.sums = entries.sums;
    this.totals = entries.totals;
    const { exports } = new WebAssembly.Instance(module, {});
    const memory = exports.memory;
    const align = (bytes) => Math.ceil(bytes / 16) * 16;
    const slots = (blocks + groups) * BLOCK;
    const centers = Math.ceil(groups / BLOCK) * BLOCK;
    this.exports = exports;
    this.dims = dims;
    this.blocks = blocks;
    this.groups = 0;
    this.codes = align(memory.buffer.byteLength);
    this.norms = this.codes + slots * dims * 4;
    this.centers = align(this.norms + slots * 4);
    this.centerNorms = this.centers + centers * dims * 4;
    this.starts = align(this.centerNorms + centers * 4);
    this.sizes = this.starts + groups * 4;
    this.points = align(this.sizes + groups * 4);
    this.state = align(this.points + JOB * dims * 4);
    this.labels = this.state + (JOB / 4) * 256;
    this.picks = align(this.labels + JOB * 4);
    this.scratch = align(this.picks + (groups ? JOB * FINAL_PROBES * 4 : 0));
    const end =
      this.scratch +
      (groups ? exports.probed_scratch(JOB, dims, groups, FINAL_PROBES) : 0);
    memory.grow(Math.ceil((end - memory.buffer.byteLength) / 65536));
    const { buffer } = memory;
    this.codeView = new Float32Array(buffer, this.codes, slots * dims);
    this.normView = new Float32Array(buffer, this.norms, slots);
    this.centerView = new Float32Array(buffer, this.centers, centers * dims);
    this.centerNormView = new Float32Array(buffer, this.centerNorms, centers);
    this.startView = new Uint32Array(buffer, this.starts, groups);
    this.sizeView = new Uint32Array(buffer, this.sizes, groups);
    this.pointView = new Float32Array(buffer, this.points, JOB * dims);
    this.labelView = new Uint32Array(buffer, this.labels, JOB);
    this.pickView = new Uint32Array(
      buffer,
      this.picks,
      groups ? JOB * FINAL_PROBES : 0,
    );
    this.center = new Float64Array(dims);
    // Whether the search of all codes and the search by group have run.
    this.warm = false;
    this.warmGroups = false;
  }

  handle(message) {
    if (message.type === "codes") {
      this.codeView.set(message.codes);
      this.normView.set(message.norms);
      this.center.set(message.center);
      // A first small call makes the engine optimize the kernel before the
      // next: a call that runs long stays unoptimized to its end.
      if (!this.warm) this.call(4);
      this.warm = true;
      return true;
    }
    if (message.type === "groups") {
      // From now on, codes are searched by group; `order` maps their
      // positions to their indices.
      this.codeView.set(message.codes);
      this.normView.set(message.norms);
      this.centerView.set(message.centers);
      this.centerNormView.set(message.centerNorms);
      this.startView.set(message.starts);
      this.sizeView.set(message.sizes);
      this.center.set(message.center);
      this.order = message.order;
      this.probes = message.probes;
      this.groups = message.starts.length;
      if (!this.warmGroups) this.call(4);
      this.warmGroups = true;
      return true;
    }
    if (message.type === "group") {
      // For grouping, codes are the points: labels `count` of them from
      // `first` with their nearest centers, in shared memory.
      const { points, centers, norms, labels, first, count } = message;
      const { dims, pointView, labelView } = this;
      this.centerView.set(centers);
      this.centerNormView.set(norms);
      for (let start = first; start < first + count; start += JOB) {
        const size = Math.min(JOB, first + count - start);
        const rows = Math.ceil(size / 4) * 4;
        pointView.set(points.subarray(start * dims, (start + size) * dims));
        for (let i = size; i < rows; i++)
          pointView.copyWithin(i * dims, (size - 1) * dims, size * dims);
        this.exports.nearest(
          this.points,
          rows,
          dims,
          this.centers,
          this.centerNorms,
          centers.length / (BLOCK * dims),
          this.state,
          this.labels,
        );
        labels.set(labelView.subarray(0, size), start);
      }
      return true;
    }
    if (message.type === "sum") {
      // Adds the splats of the jobs in `slots` to the sums of the entries
      // from `from` up to `to`, in the splats' order.
      const { slots, counts, from, to } = message;
      const { dims, sums, totals } = this;
      for (let j = 0; j < slots.length; j++) {
        const { bits, labels, weights } = this.jobs[slots[j]];
        for (let i = 0; i < counts[j]; i++) {
          const c = labels[i];
          if (c < from || c >= to) continue;
          const w = weights[i];
          for (let d = 0; d < dims; d++)
            sums[c * dims + d] += w * valueAt(bits, i * dims + d);
          totals[c] += w;
        }
      }
      return true;
    }
    // A job: labels the first `count` splats of its slot. With `pick`,
    // their groups are written to the slot's `picks`, or with `reuse` those
    // that it holds are searched.
    const { slot, count, pick, reuse } = message;
    const { bits, labels, picks } = this.jobs[slot];
    const { dims, center, pointView, labelView, pickView, order, probes } =
      this;
    // Points relative to the center; the last fills the final group of 4.
    const rows = Math.ceil(count / 4) * 4;
    for (let i = 0; i < rows; i++) {
      const row = Math.min(i, count - 1) * dims;
      for (let d = 0; d < dims; d++)
        pointView[i * dims + d] = valueAt(bits, row + d) - center[d];
    }
    if (reuse) {
      pickView.set(picks.subarray(0, count * probes));
      for (let i = count; i < rows; i++)
        pickView.copyWithin(i * probes, (count - 1) * probes, count * probes);
    }
    this.call(rows, reuse);
    if (!this.groups) labels.set(labelView.subarray(0, count));
    else for (let i = 0; i < count; i++) labels[i] = order[labelView[i]];
    if (pick && !reuse) picks.set(pickView.subarray(0, count * probes));
    return true;
  }

  call(rows, reuse = false) {
    if (!this.groups) {
      this.exports.nearest(
        this.points,
        rows,
        this.dims,
        this.codes,
        this.norms,
        this.blocks,
        this.state,
        this.labels,
      );
      return;
    }
    this.exports.probed(
      this.points,
      rows,
      this.dims,
      this.centers,
      this.centerNorms,
      this.groups,
      this.codes,
      this.norms,
      this.starts,
      this.sizes,
      this.probes,
      this.picks,
      reuse ? 1 : 0,
      this.scratch,
      this.labels,
    );
  }
}
