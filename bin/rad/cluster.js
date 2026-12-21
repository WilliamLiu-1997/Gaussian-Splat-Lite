// SH codebook clustering adapted from MIT-licensed code. See THIRD_PARTY_LICENSES.md.
import { clusterRows, fitting } from "../core/cluster/cluster.js";
import { JOB } from "../core/cluster/nearest.js";
import { RAD_SH_DIMS } from "../core/lod/records.js";
import { HALF } from "../core/math.js";
import { Progress } from "../core/progress.js";
import { PagedArray } from "../core/storage/PagedArray.js";
import { shCodeCount } from "./splats.js";

// Reads splats' SH as rows of half bits, the bands one after another, with
// their weights, area × opacity, from the column buildLod() made.
class Rows {
  constructor(splats, dims) {
    this.Type = Uint16Array;
    this.splats = splats;
    this.dims = dims;
    this.length = splats.length;
    this.kept = Number.POSITIVE_INFINITY;
    this.column = new Uint16Array(JOB * RAD_SH_DIMS.at(-1));
  }

  keep(bytes) {
    this.kept = fitting(bytes, this.dims * 2 + 8, this.splats.maxSh + 1);
  }

  read(base, count, bits, weights) {
    this.bands(base, count, bits);
    this.weigh(base, count, weights);
  }

  // The SH of `count` rows from `base`, as half bits, into `bits`.
  bands(base, count, bits) {
    const { splats, dims, column, kept } = this;
    let offset = 0;
    for (let band = 0; band < splats.maxSh; band++) {
      const size = RAD_SH_DIMS[band];
      splats.sh[band].scan(base * size, column, count * size, kept * size);
      for (let i = 0; i < count; i++)
        for (let d = 0; d < size; d++)
          bits[i * dims + offset + d] = column[i * size + d];
      offset += size;
    }
  }

  weigh(base, count, weights) {
    this.splats.weight.scan(base, weights, count, this.kept);
  }
}

// Clusters SH into shCodeCount(length, shCodebook) entries with weighted
// k-means as Spark does: entries start at evenly spaced splats,
// each of `iterations` moves them to the weighted mean of their splats, an
// entry without any stays, and a final pass labels each splat with its
// nearest entry. Weights are area × opacity. Training uses 10% of the
// splats, at least 64 per entry, sampled in proportion to their weights;
// with many entries, passes search only groups of them, and most iterations
// the groups that an earlier one found. Returns the entries, `count` rows
// of `dims` SH coefficients, and the labels.
export async function clusterSh(splats, iterations, module, shCodebook) {
  const { workspace, length } = splats;
  const dims = RAD_SH_DIMS.slice(0, splats.maxSh).reduce((a, b) => a + b, 0);
  const count = shCodeCount(length, shCodebook);
  const rows = new Rows(splats, dims);
  // With room for an entry per splat, the codebook is the splats' SH.
  if (count === length) return everyRow(rows, workspace);
  return clusterRows(rows, workspace, iterations, module, count);
}

// The codebook with an entry for each of the rows, in their order: each
// row's own SH, so that its label is its index.
function everyRow(rows, workspace) {
  const { dims, length } = rows;
  // Half values are exact in single precision; nothing is summed.
  workspace.expect(length * dims * 4);
  const codes = new Float32Array(length * dims);
  const labels = new PagedArray(
    workspace,
    length <= 65536 ? Uint16Array : Uint32Array,
  );
  const bits = new Uint16Array(JOB * dims);
  const indices = new labels.Type(JOB);
  // The rows are read once: none needs to stay in the cache.
  rows.keep(0);
  const progress = new Progress("Collecting SH codebook", length);
  for (let base = 0; base < length; base += JOB) {
    const size = Math.min(JOB, length - base);
    rows.bands(base, size, bits);
    for (let i = 0; i < size * dims; i++)
      codes[base * dims + i] = HALF[bits[i]];
    for (let i = 0; i < size; i++) indices[i] = base + i;
    labels.write(base, indices, size);
    progress.update(base + size);
  }
  progress.finish(`${length} entries`);
  return { count: length, dims, codes, labels };
}
