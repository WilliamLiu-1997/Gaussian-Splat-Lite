// LOD storage and merging adapted from MIT-licensed code. See THIRD_PARTY_LICENSES.md.
import {
  MIN_ASPECT,
  SCALE,
  area,
  covariance,
  determinant,
  eigens,
  half,
  halfBits,
  opacityRadius,
  quaternion,
} from "../math.js";

// RGB coefficients per band, starting at SH1.
export const SH_DIMS = [9, 15, 21, 27];
export const RAD_SH_DIMS = SH_DIMS.slice(0, 3);

// What retain() finds a splat to be.
export const KEEP = 0;
export const INVALID = 1;
export const EMPTY = 2;
export const CROPPED = 3;
// A worker found a page that is not cached.
export const LATER = 4;

// Set feature size and area. For a parent, preserve its children's combined
// weight using the area of the stored shape.
export function refresh(record, at = 0, weight = undefined) {
  const x = SCALE[halfBits(record[at + 7])];
  const y = SCALE[halfBits(record[at + 8])];
  const z = SCALE[halfBits(record[at + 9])];
  const surface = area(x, y, z);
  if (weight !== undefined) record[at + 3] = Math.fround(weight / surface);
  record[at + 15] = Math.fround(surface);
  record[at + 14] = Math.fround(
    2 * Math.max(x, y, z) * opacityRadius(record[at + 3]),
  );
}

// Whether a record has no negative opacity and no NaN or infinite values but
// zero scales (log scale -Infinity).
export function validRecord(record) {
  if (record[3] < 0) return false;
  for (let d = 0; d < 16; d++)
    if (
      !Number.isFinite(record[d]) &&
      !(d >= 7 && d <= 9 && record[d] === Number.NEGATIVE_INFINITY)
    )
      return false;
  return true;
}

// Classifies a valid record after refresh(), including optional cropping.
export function filterRecord(record, withinDist) {
  if (record[3] <= 0 || record[14] <= 0) return EMPTY;
  if (!withinDist) return KEEP;
  const [x, y, z, radius] = withinDist;
  return Math.hypot(record[0] - x, record[1] - y, record[2] - z) > radius
    ? CROPPED
    : KEEP;
}

// Merges two splats, given their Similarities terms `ca` and `cb` and
// weights (area × opacity), into the record `out`; `w` and `v` are then their
// blend weights.
export class Merger {
  constructor() {
    this.cov = new Float64Array(6);
    this.matrix = new Float64Array(9);
    this.vectors = new Float64Array(9);
    this.rotation = new Float64Array(9);
    this.axes = new Uint8Array(3);
    this.w = 0;
    this.v = 0;
  }
  run(ca, cb, wa, wb, out) {
    const total = wa + wb;
    // Single-axis splats can pass filtering with zero area.
    const w = total === 0 ? 0.5 : wa / total;
    const v = total === 0 ? 0.5 : wb / total;
    this.w = w;
    this.v = v;
    for (let d = 0; d < 3; d++) {
      out[d] = Math.fround(ca[d] * w + cb[d] * v);
      out[4 + d] = half(ca[3 + d] * w + cb[3 + d] * v);
    }
    // The between-center covariance is w * v * delta * deltaᵀ.
    const dx = ca[0] - cb[0];
    const dy = ca[1] - cb[1];
    const dz = ca[2] - cb[2];
    const cross = w * v;
    const wx = cross * dx;
    const wy = cross * dy;
    const wz = cross * dz;
    const cov = this.cov;
    cov[0] = ca[6] * w + cb[6] * v + wx * dx;
    cov[1] = ca[7] * w + cb[7] * v + wy * dy;
    cov[2] = ca[8] * w + cb[8] * v + wz * dz;
    cov[3] = ca[9] * w + cb[9] * v + wx * dy;
    cov[4] = ca[10] * w + cb[10] * v + wx * dz;
    cov[5] = ca[11] * w + cb[11] * v + wy * dz;
    for (const value of cov)
      if (!Number.isFinite(value)) throw new Error("LOD covariance overflow");
    eigens(cov, this.matrix, this.vectors, this.axes);
    const r = this.rotation;
    const floor = this.matrix[this.axes[0] * 4] * MIN_ASPECT ** 2;
    for (let col = 0; col < 3; col++) {
      const axis = this.axes[col];
      const norm = Math.hypot(
        this.vectors[axis],
        this.vectors[3 + axis],
        this.vectors[6 + axis],
      );
      for (let row = 0; row < 3; row++)
        r[col * 3 + row] = this.vectors[row * 3 + axis] / norm;
      out[7 + col] = Math.max(
        1e-30,
        Math.sqrt(Math.max(floor, this.matrix[axis * 3 + axis])),
      );
    }
    if (
      r[0] * (r[4] * r[8] - r[5] * r[7]) -
        r[3] * (r[1] * r[8] - r[2] * r[7]) +
        r[6] * (r[1] * r[5] - r[2] * r[4]) <
      0
    ) {
      r[6] *= -1;
      r[7] *= -1;
      r[8] *= -1;
    }
    for (let d = 7; d <= 9; d++) out[d] = half(Math.log(out[d]));
    quaternion(r, out);
    for (let d = 10; d <= 13; d++) out[d] = half(out[d]);
    refresh(out, 0, total);
    if (!Number.isFinite(out[14]) || !Number.isFinite(out[15]))
      throw new Error("LOD scale overflow");
  }
}

export class Similarities {
  constructor(splats) {
    this.splats = splats;
    this.record = new Float64Array(16);
    this.cov = new Float64Array(6);
    this.rotation = new Float64Array(9);
  }
  // The terms of splat `index`, then its weight as merge() sets it.
  get(index, out) {
    const record = this.splats.read(index, this.record);
    this.terms(record, out);
    out[13] = record[15] * record[3];
    return out;
  }
  // The terms of `record`: center, color, covariance and log determinant.
  terms(record, out) {
    covariance(record, this.cov, this.rotation);
    for (let d = 0; d < 3; d++) {
      out[d] = record[d];
      out[3 + d] = record[4 + d];
    }
    for (let d = 0; d < 6; d++) out[6 + d] = Math.fround(this.cov[d]);
    out[12] = Math.fround(0.25 * Math.log(determinant(this.cov)));
    return out;
  }
}
