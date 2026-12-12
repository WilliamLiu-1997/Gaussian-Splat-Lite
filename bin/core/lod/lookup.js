// Candidate search adapted from MIT-licensed code. See THIRD_PARTY_LICENSES.md.
import { HALF, halfBits } from "../math.js";
import { STRIDE } from "./grid-order.js";

export const NONE = 0xffffffff;
// An entry holds Similarities.get()'s 13 terms: the center, covariance and
// log determinant as floats and the color as halves, which it is exactly.
// Consecutive entries of one cell form a run within each 32-entry removal
// word. The high half of BLUE stores its first bit index. LINK points to
// the preceding run.
const COLOR = 10;
export const BLUE = 11;
export const NODE = 12;
export const LINK = 13;
const WEIGHT = 14;
const pair = new Uint32Array(2);
const double = new Float64Array(pair.buffer);
// Writes the entry of splat `node` at `offset` of `values` and `words`, the
// float and word views of one memory: its terms `tuple` and its weight.
export function writeEntry(values, words, offset, node, tuple, weight) {
  for (let d = 0; d < 3; d++) values[offset + d] = tuple[d];
  for (let d = 0; d < 7; d++) values[offset + 3 + d] = tuple[6 + d];
  words[offset + COLOR] = halfBits(tuple[3]) | (halfBits(tuple[4]) << 16);
  words[offset + BLUE] = halfBits(tuple[5]);
  words[offset + NODE] = node;
  words[offset + LINK] = NONE;
  double[0] = weight;
  words[offset + WEIGHT] = pair[0];
  words[offset + WEIGHT + 1] = pair[1];
}

// A cell's hash XORs one term per axis. Above three bits for the cell in its
// block of 2 cells per axis, a term mixes the low and high 32 bits of the
// block's coordinate: the cells of a block take consecutive slots, so the
// cells around a query lie on few cache lines.
const LOW = [73856093, 19349663, 83492791];
const HIGH = [1640531535, 1597334677, 3812015801];
function term(value, d) {
  const block = Math.floor(value / 2);
  return (
    ((Math.imul(block, LOW[d]) ^
      Math.imul(Math.floor(block / 4294967296), HIGH[d])) <<
      3) |
    ((value - block * 2) << d)
  );
}
export function cellHash(x, y, z) {
  return (term(x, 0) ^ term(y, 1) ^ term(z, 2)) >>> 0;
}

// Above 2^32 slots the probe's high bit no longer fits a u32 mask.
export function wrapSlot(index, mask) {
  return mask <= 0xffffffff ? (index & mask) >>> 0 : index % (mask + 1);
}

// Finds candidates in a grid's tables: the Grid itself on the main thread,
// and workers through SharedColumns. A removed entry has its bit set in
// `gone`, so that removing one leaves the pages of entries unchanged.
export class Lookup {
  constructor(entries, slots, gone, capacity, step, origin) {
    this.entries = entries;
    this.slots = slots;
    this.gone = gone;
    this.capacity = capacity;
    this.step = step;
    // Reused for cell lookups.
    this.inverse = 1 / step;
    this.origin = origin;
    // Overlapping searches acquire the head after its entry and link are ready.
    this.concurrent = false;
    this.terms = new Int32Array(9);
  }

  cell(value, axis) {
    return Math.floor(value * this.inverse) - this.origin[axis];
  }

  // The slot of cell (x, y, z), or the free slot for it. A slot is a cell
  // hash and its newest entry + 1, which is 0 in free slots. Keep that
  // head for find() so it does not have to look up the slot twice.
  slot(hash, x, y, z) {
    const mask = this.capacity - 1;
    // Triangular probing visits every slot of a power-of-two table.
    let stride = 0;
    for (
      let slot = wrapSlot(hash, mask);
      ;
      slot = wrapSlot(slot + ++stride, mask)
    ) {
      const words = this.slots.page(slot * 2);
      const at = this.slots.offset(slot * 2);
      const head = this.concurrent
        ? Atomics.load(words, at + 1)
        : words[at + 1];
      if (!head) {
        this.slotHead = 0;
        return slot;
      }
      if (words[at] !== hash) continue;
      const floats = this.entries.page((head - 1) * STRIDE);
      const offset = this.entries.offset((head - 1) * STRIDE);
      if (
        this.cell(floats[offset], 0) === x &&
        this.cell(floats[offset + 1], 1) === y &&
        this.cell(floats[offset + 2], 2) === z
      ) {
        this.slotHead = head;
        return slot;
      }
    }
  }

  // Copies an entry's similarity terms and then its weight into `out` and
  // returns its node.
  read(entry, out) {
    const page = this.entries.at(entry * STRIDE);
    const offset = this.entries.offset(entry * STRIDE);
    const { values, words } = page;
    for (let d = 0; d < 3; d++) out[d] = values[offset + d];
    out[3] = HALF[words[offset + COLOR] & 0xffff];
    out[4] = HALF[words[offset + COLOR] >>> 16];
    out[5] = HALF[words[offset + BLUE] & 0xffff];
    for (let d = 0; d < 7; d++) out[6 + d] = values[offset + 3 + d];
    pair[0] = words[offset + WEIGHT];
    pair[1] = words[offset + WEIGHT + 1];
    out[13] = double[0];
    return words[offset + NODE];
  }

  // Whether `entry` is removed.
  isRemoved(entry) {
    return (this.gone.get(entry >>> 5) >>> (entry & 31)) & 1;
  }

  // The best entry other than `self` in the 27 neighboring cells, scoring
  // at least `minimum`. Reverse traversal and >= keep the first forward tie.
  // With `cells`, search only marked cells and entries from `from` on.
  find(
    query,
    self,
    from = 0,
    cells = undefined,
    minimum = Number.NEGATIVE_INFINITY,
  ) {
    const qx = query[0];
    const qy = query[1];
    const qz = query[2];
    const red = query[3];
    const green = query[4];
    const blue = query[5];
    const cxx = query[6];
    const cyy = query[7];
    const czz = query[8];
    const cxy = query[9];
    const cxz = query[10];
    const cyz = query[11];
    const logDet = query[12];
    const finiteLogDet = Number.isFinite(logDet);
    const gx = this.cell(qx, 0);
    const gy = this.cell(qy, 1);
    const gz = this.cell(qz, 2);
    const terms = this.terms;
    for (let d = -1; d <= 1; d++) {
      terms[1 + d] = term(gx + d, 0);
      terms[4 + d] = term(gy + d, 1);
      terms[7 + d] = term(gz + d, 2);
    }
    const entries = this.entries;
    const gone = this.gone;
    let best = NONE;
    let metric = minimum;
    const selfWord = self >>> 5;
    const selfBit = 1 << (self & 31);
    let lowDet = Number.POSITIVE_INFINITY;
    let lowLog = 0;
    let home = NONE;
    let near = NONE;
    for (let dz = 1; dz >= -1; dz--) {
      for (let dy = 1; dy >= -1; dy--) {
        for (let dx = 1; dx >= -1; dx--) {
          const hash = (terms[1 + dx] ^ terms[4 + dy] ^ terms[7 + dz]) >>> 0;
          if (cells && !cells.has(hash)) continue;
          const slot = this.slot(hash, gx + dx, gy + dy, gz + dz);
          if (!dx && !dy && !dz) home = slot;
          const head = this.slotHead;
          let entry = head ? head - 1 : NONE;
          // Lists run from the newest entry down.
          while (entry !== NONE && entry >= from) {
            const word = entry >>> 5;
            const bits = gone.get(word) | (word === selfWord ? selfBit : 0);
            const page = entries.at(entry * STRIDE);
            const b = page.values;
            const w = page.words;
            const last = entry & 31;
            const at = entries.offset(entry * STRIDE);
            const base = at - last * STRIDE;
            const first = w[at + BLUE] >>> 16;
            const lower = Math.max(first, from - word * 32);
            let live = ~bits & (-1 << lower) & (0xffffffff >>> (31 - last));
            entry = w[at + LINK];
            while (live) {
              const bit = 31 - Math.clz32(live);
              live ^= 1 << bit;
              const o = base + bit * STRIDE;
              // The covariance sum has eight times the mean's determinant
              // and half its inverse quadratic form.
              const xx = cxx + b[o + 3];
              const yy = cyy + b[o + 4];
              const zz = czz + b[o + 5];
              const xy = cxy + b[o + 6];
              const xz = cxz + b[o + 7];
              const yz = cyz + b[o + 8];
              const minorXX = yy * zz - yz * yz;
              const minorXY = xy * zz - yz * xz;
              const minorXZ = xy * yz - yy * xz;
              const det = xx * minorXX - xy * minorXY + xz * minorXZ;
              const diag = Math.max(Math.abs(xx), Math.abs(yy), Math.abs(zz));
              const x = b[o] - qx;
              const y = b[o + 1] - qy;
              const z = b[o + 2] - qz;
              let distance;
              const otherLogDet = b[o + 9];
              if (
                finiteLogDet &&
                Number.isFinite(otherLogDet) &&
                det >= 1e-9 * Math.max(diag * diag * diag, 8e-30)
              ) {
                const quad =
                  (minorXX * x * x +
                    (xx * zz - xz * xz) * y * y +
                    (xx * yy - xy * xy) * z * z +
                    2 *
                      (-minorXY * x * y +
                        minorXZ * x * z +
                        (xy * xz - xx * yz) * y * z)) /
                  det;
                const spatial = 0.25 * quad;
                // log is monotone and each color penalty can only lower the
                // score. A strict bound keeps candidates tied with the best.
                if (
                  det >= lowDet &&
                  -(spatial + lowLog - logDet - otherLogDet) < metric
                )
                  continue;
                const shape = 0.5 * Math.log(det * 0.125);
                if (det < lowDet) {
                  lowDet = det;
                  lowLog = shape;
                }
                distance = spatial + shape - logDet - otherLogDet;
              } else {
                // Flat covariances can lose a determinant before or after
                // summing. Mean variance still gives separation a scale.
                const variance = (xx + yy + zz) / 3 || this.step * this.step;
                distance = (0.25 * (x * x + y * y + z * z)) / variance;
              }
              const color = w[o + COLOR];
              const score =
                -distance -
                (red - HALF[color & 0xffff]) ** 2 -
                (green - HALF[color >>> 16]) ** 2 -
                (blue - HALF[w[o + BLUE] & 0xffff]) ** 2;
              const value = Number.isNaN(score)
                ? Number.NEGATIVE_INFINITY
                : score;
              if (value >= metric) {
                best = word * 32 + bit;
                metric = value;
                near = slot;
              }
            }
          }
        }
      }
    }
    this.metric = metric;
    // The slots of the query's cell, if visited, and of the best's cell.
    this.home = home;
    this.near = near;
    return best;
  }
}
