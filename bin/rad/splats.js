// LOD storage and merging adapted from MIT-licensed code. See THIRD_PARTY_LICENSES.md.
import { MergeTree } from "../core/lod/MergeTree.js";
import {
  CROPPED,
  INVALID,
  KEEP,
  LATER,
  RAD_SH_DIMS,
  filterRecord,
  refresh,
  validRecord,
} from "../core/lod/records.js";
import { HALF, half, halfArray } from "../core/math.js";
import { Progress } from "../core/progress.js";
import { IndexArray, PagedArray } from "../core/storage/PagedArray.js";
import { Permutation } from "../core/storage/Permutation.js";
import { PAGE_BYTES } from "../core/storage/spill.js";

// One SH code per eight rows unless a size is requested, capped at the
// row count and 256K entries.
export const shCodeCount = (count, entries) =>
  Math.min(count, 262144, entries ?? Math.ceil(count / 8));
// Words of a splat's shape, what chunkTree() reads of its record: the
// center as three floats, then the half bits of the log scales and the
// rotation, two to a word. All but the center are half values; see receive()
// and Merger.run().
export const SHAPE_WORDS = 7;
// Consecutive splats whose shapes are written at a time.
const SHAPE_BLOCK = 4096;

export class Splats extends MergeTree {
  // `filter.start(count)` creates the Pool once the decoder knows the count;
  // arrived() checks complete batches with `filter.withinDist` as the crop.
  constructor(workspace, maxSh, filter) {
    super(workspace);
    this.maxSh = maxSh;
    this.inputSh = 0;
    this.invalid = 0;
    this.cropped = 0;
    // What retain() checks: the Pool and crop, the fields that every splat
    // needs and how far each has arrived, the splats checked, and the first
    // `kept` of them, which stay.
    this.filter = filter;
    this.pool = undefined;
    this.withinDist = filter.withinDist;
    this.fields = [];
    this.received = {};
    this.checked = 0;
    this.kept = 0;
    this.columns = undefined;
    this.record = new Float64Array(16);
    this.rows = RAD_SH_DIMS.map((dims) => new Uint16Array(dims));
    this.sh = RAD_SH_DIMS.map(() => new PagedArray(workspace, Uint16Array));
    // The two children of the i-th merged splat are entries 2i and 2i + 1 of
    // `children`. Once buildLod() has laid out the tree, a splat's children
    // are the childCount consecutive rows from row childStart.
    this.childStart = new PagedArray(workspace, Float64Array);
    this.childCount = new IndexArray(workspace);
    // Area × opacity for merging and, after selection clears the column,
    // for SH clustering in chunk order.
    this.weight = new PagedArray(workspace, Float64Array);
    // Each splat's shape while buildLod() builds the tree; see shape().
    this.shapes = undefined;
    // Sorted leaf -> decoded SH row. mergeSh() reuses it for merge-read order.
    this.shOrder = undefined;
  }

  receive(name, base, values) {
    if (name === "ply") return;
    if (name === "init") {
      if (base > 0xffffffff) throw new Error("Input exceeds u32 index limit");
      this.length = base;
      this.records.length = base * 16;
      this.inputSh = values[0];
      this.maxSh = Math.min(this.maxSh, this.inputSh);
      for (let band = 0; band < this.maxSh; band++)
        this.sh[band].length = base * RAD_SH_DIMS[band];
      this.pool = this.filter.start(base);
      this.fields = ["center", "opacity", "rgb", "scale", "quat"];
      for (let band = 0; band < this.maxSh; band++)
        this.fields.push(`sh${band + 1}`);
      return;
    }
    if (!values.length) return;
    if (name.startsWith("sh")) {
      const band = Number(name[2]) - 1;
      if (band >= this.maxSh) return;
      this.sh[band].write(base * RAD_SH_DIMS[band], values);
      this.arrived(name, base + values.length / RAD_SH_DIMS[band]);
      return;
    }
    const [field, dims] = {
      center: [0, 3],
      opacity: [3, 1],
      rgb: [4, 3],
      scale: [7, 3],
      lnScale: [7, 3],
      quat: [10, 4],
    }[name];
    const { records } = this;
    const count = values.length / dims;
    for (let i = 0; i < count; ) {
      this.workspace.check();
      const index = (base + i) * 16;
      const page = records.page(index, true);
      let offset = index & records.mask;
      const end = Math.min(count, i + (records.items - offset) / 16);
      for (; i < end; i++, offset += 16) {
        const at = i * dims;
        for (let d = 0; d < dims; d++) {
          let value = values[at + d];
          if (name === "scale") value = Math.log(value);
          page[offset + field + d] = field === 0 ? value : half(value);
        }
      }
    }
    this.arrived(name === "lnScale" ? "scale" : name, base + count);
  }

  // Skips empty splats and counts invalid ones in `invalid`: NaN or infinite
  // values, including a zero rotation, which the decoder normalizes to NaN.
  // Optionally keeps only centers within [x, y, z, radius], counting the
  // otherwise usable splats outside this sphere in `cropped`. Most splats
  // are checked as their fields arrive, see arrived(); this checks the rest.
  retain() {
    const { length, pool } = this;
    const from = this.checked;
    const progress = new Progress("Filtering splats", length - from);
    const block = pool.results.length;
    while (this.checked < length) {
      this.check(Math.min(block, length - this.checked));
      progress.update(this.checked - from);
    }
    const count = this.kept;
    this.length = count;
    this.records.length = count * 16;
    for (let band = 0; band < this.maxSh; band++)
      this.sh[band].length = count * RAD_SH_DIMS[band];
    progress.finish(`${count} usable splats`);
  }

  // Notes that the splats before `end` have `field`, and checks those that
  // have every field, a block at a time while their pages are cached.
  arrived(field, end) {
    this.received[field] = Math.max(this.received[field] ?? 0, end);
    let complete = this.length;
    for (const key of this.fields)
      complete = Math.min(complete, this.received[key] ?? 0);
    const block = this.pool.results.length;
    while (complete - this.checked >= block) this.check(block);
  }

  // Workers refresh, check and crop the next `size` splats; this thread
  // checks those they leave, and moves kept splats after the splats kept so
  // far.
  check(size) {
    const { pool, withinDist, record, rows } = this;
    const { results } = pool;
    this.columns ??= [
      [this.records.share(), 16],
      ...this.sh
        .slice(0, this.maxSh)
        .map((column, band) => [column.share(), RAD_SH_DIMS[band]]),
    ];
    const base = this.checked;
    for (const [column, stride] of this.columns)
      column.load(
        base * stride,
        (base + size) * stride,
        column === this.records,
      );
    pool.check(this, base, size, withinDist);
    let count = this.kept;
    for (let i = 0; i < size; i++) {
      const index = base + i;
      let state = results[i];
      const later = state === LATER;
      if (later) {
        this.read(index, record);
        refresh(record);
        state = !this.valid(index, record, rows)
          ? INVALID
          : filterRecord(record, withinDist);
      }
      if (state === INVALID) this.invalid++;
      if (state === CROPPED) this.cropped++;
      if (state !== KEEP) continue;
      if (count !== index || later) {
        if (!later) this.read(index, record);
        this.records.write(count * 16, record);
      }
      if (count !== index) {
        for (let band = 0; band < this.maxSh; band++) {
          const dims = RAD_SH_DIMS[band];
          this.sh[band].read(index * dims, rows[band]);
          this.sh[band].write(count * dims, rows[band]);
        }
      }
      // The record's page is cached.
      this.sizes.set(count, this.records.get(count * 16 + 14));
      count++;
    }
    this.kept = count;
    this.checked += size;
  }

  // Also reads the splat's SH coefficients into `rows`.
  valid(index, record, rows) {
    if (!validRecord(record)) return false;
    for (let band = 0; band < this.maxSh; band++) {
      const row = rows[band];
      this.sh[band].read(index * row.length, row);
      for (const bits of row) if (!Number.isFinite(HALF[bits])) return false;
    }
    return true;
  }

  // RAD chunk ordering uses packed shapes for sorted leaves and merged nodes.
  prepareShapes() {
    this.shapes = new PagedArray(this.workspace, Uint32Array);
    this.shapeCount = 0;
    this.shapeRows = new Uint32Array(SHAPE_BLOCK * SHAPE_WORDS);
    this.shapeFloats = new Float32Array(this.shapeRows.buffer);
    this.shapeFields = new Float32Array(SHAPE_BLOCK * 7);
    this.shapeBits = new Uint16Array(SHAPE_BLOCK * 7);
  }

  shape(record) {
    if (this.shapeCount === SHAPE_BLOCK) this.writeShapes();
    const i = this.shapeCount++;
    for (let d = 0; d < 3; d++)
      this.shapeFloats[i * SHAPE_WORDS + d] = record[d];
    for (let d = 0; d < 7; d++) this.shapeFields[i * 7 + d] = record[7 + d];
  }

  // Writes the shapes that shape() noted.
  writeShapes() {
    const count = this.shapeCount;
    if (!count) return;
    const bits = halfArray(this.shapeFields, this.shapeBits, count * 7);
    const rows = this.shapeRows;
    for (let i = 0; i < count; i++) {
      const row = i * SHAPE_WORDS;
      const at = i * 7;
      rows[row + 3] = bits[at] | (bits[at + 1] << 16);
      rows[row + 4] = bits[at + 2] | (bits[at + 3] << 16);
      rows[row + 5] = bits[at + 4] | (bits[at + 5] << 16);
      rows[row + 6] = bits[at + 6];
    }
    this.shapes.write(this.shapes.length, rows, count * SHAPE_WORDS);
    this.shapeCount = 0;
  }

  append(a, b, out, w, v) {
    const index = super.append(a, b, out, w, v);
    this.shape(out);
    this.weight.set(index, out[15] * out[3]);
    return index;
  }

  // Blend one band at a time, gathering its retained rows into chunk order
  // before the next band needs space for intermediate parents.
  mergeSh(indices, pool) {
    this.workspace.rest([]);
    const initial = this.shOrder.length;
    // Each leaf occurs once, as a merge child or the lone root. Replace its
    // decoded SH row with its position in merge-read order.
    const reads = new IndexArray(this.workspace);
    const collecting = new Progress(
      "Collecting SH order",
      this.length - initial,
    );
    for (let k = 0; k < (this.length - initial) * 2; k++) {
      const child = this.children.get(k);
      if (child < initial) {
        reads.push(this.shOrder.get(child));
        this.shOrder.set(child, reads.length - 1);
      }
      if ((k & 4095) === 0) collecting.update(k / 2);
    }
    if (this.length === initial) {
      reads.push(this.shOrder.get(0));
      this.shOrder.set(0, 0);
    }
    collecting.finish();
    const leafRows = new Permutation(
      this.workspace,
      reads.consumingRange(),
      initial,
      "Preparing SH order",
    );
    reads.dispose();

    // Only leaf rows change in merge-read order. Parent rows keep their tree indices.
    const order = new Progress("Collecting LOD SH order", indices.length);
    for (let i = 0; i < indices.length; i++) {
      const node = indices.get(i);
      if (node < initial) indices.set(i, this.shOrder.get(node));
      if ((i & 4095) === 0) order.update(i);
    }
    order.finish();
    this.shOrder.dispose();
    const chunkRows = new Permutation(
      this.workspace,
      indices.consumingRange(),
      this.length,
      "Preparing LOD SH order",
    );
    indices.dispose();

    for (let band = 0; band < this.maxSh; band++) {
      const dims = RAD_SH_DIMS[band];
      const column = leafRows.apply(this.sh[band], dims, pool, {
        label: `Reordering SH${band + 1}`,
      });
      const last = band + 1 === this.maxSh;
      if (last) leafRows.dispose();
      this.blendSh(column, band, initial, pool);
      if (last) {
        this.children.dispose();
        this.blend.dispose();
      }
      this.sh[band] = chunkRows.apply(column, dims, pool, {
        label: `Reordering LOD SH${band + 1}`,
      });
    }
    chunkRows.dispose();
  }

  // Workers blend earlier children. The main thread resolves dependencies
  // within a batch in creation order, rounding each parent to FP16.
  blendSh(column, band, initial, pool) {
    const { nodes, entries, later, blends } = pool;
    const dims = RAD_SH_DIMS[band];
    const size = later.length;
    const rows = [new Uint16Array(dims), new Uint16Array(dims)];
    const progress = new Progress(
      `Blending SH${band + 1}`,
      this.length - initial,
    );
    // The batch that last counted each page of the column.
    const counted = new Float64Array(
      Math.ceil((this.length * dims) / column.items),
    );
    let batch = 0;
    // The row of the next decoded splat that a merge reads.
    let next = 0;
    for (let start = initial; start < this.length; ) {
      const limit = Math.min(size, this.length - start);
      const pages = Math.max(
        1,
        Math.floor(this.workspace.capacity / PAGE_BYTES / 2),
      );
      batch++;
      let taken = 0;
      let count = 0;
      // Load the pages of the children's rows for the workers. Consecutive
      // splats' children often share pages; a page evicted meanwhile is a
      // miss that the main thread blends.
      let left = -1;
      let right = -1;
      while (count < limit) {
        const k = (start + count - initial) * 2;
        const a = this.children.get(k);
        const b = this.children.get(k + 1);
        const ra = a < initial ? next : a;
        const rb = b < initial ? next + Number(a < initial) : b;
        const pa = Math.floor((ra * dims) / column.items);
        const pb = Math.floor((rb * dims) / column.items);
        let added = Number(ra < start && counted[pa] !== batch);
        if (rb < start && counted[pb] !== batch && !(added && pb === pa))
          added++;
        if (count && taken + added > pages) break;
        taken += added;
        if (ra < start) counted[pa] = batch;
        if (rb < start) counted[pb] = batch;
        next += Number(a < initial) + Number(b < initial);
        const i = count++;
        nodes[i] = ra;
        entries[i] = rb;
        blends[i * 2] = this.blend.get(k);
        blends[i * 2 + 1] = this.blend.get(k + 1);
        later[i] = Number(ra >= start || rb >= start);
        if (later[i]) continue;
        if (pa !== left) {
          left = pa;
          column.page(ra * dims);
        }
        if (pb !== right) {
          right = pb;
          column.page(rb * dims);
        }
      }
      pool.blend(column, start, count, dims, rows);
      start += count;
      progress.update(start - initial);
    }
    progress.finish();
  }

  // Moves record indices[i] to row i. The caller owns the index array.
  // The splats' sizes, weights and shapes, and the bounds of their centers,
  // come from the records while each window of them is cached.
  reorder(indices, pool) {
    const permutation = new Permutation(
      this.workspace,
      indices,
      this.length,
      "Preparing splat order",
    );
    const sizes = this.sizes;
    const bounds = {
      min: [0, 1, 2].map(() => Number.POSITIVE_INFINITY),
      max: [0, 1, 2].map(() => Number.NEGATIVE_INFINITY),
    };
    const record = new Float64Array(16);
    this.records = permutation.apply(this.records, 16, pool, {
      label: "Reordering splats",
      visit: (records, start, end) => {
        for (let i = start; i < end; i++) {
          records.read(i * 16, record, 16);
          for (let d = 0; d < 3; d++) {
            bounds.min[d] = Math.min(bounds.min[d], record[d]);
            bounds.max[d] = Math.max(bounds.max[d], record[d]);
          }
          sizes.set(i, record[14]);
          if (this.shapes) {
            this.weight.set(i, record[15] * record[3]);
            this.shape(record);
          }
        }
      },
    });
    this.bounds = bounds;
    permutation.dispose();
  }

  dispose() {
    super.dispose();
    for (const column of this.sh) column.dispose();
    this.childStart.dispose();
    this.childCount.dispose();
    this.weight.dispose();
    this.shapes?.dispose();
  }
}
