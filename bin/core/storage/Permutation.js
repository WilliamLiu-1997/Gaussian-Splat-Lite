import { Progress } from "../progress.js";
import { IndexArray, PagedArray } from "./PagedArray.js";
import { bucketOrder, bucketSpan } from "./bucket-order.js";
import { PAGE_BYTES } from "./spill.js";

// Source row -> target row + 1; zero marks a row that is dropped. Bucket by
// source range until it fits in the cache. The input streams past the active
// range, and a split appends to at most 64 bucket tails.
function invert(indices, rows, targets, block, label) {
  const { workspace, items } = targets;
  const progress = label && new Progress(label, 2 * indices.length);
  let completed = 0;

  function fill(order, first, size, paired) {
    const stride = paired ? 2 : 1;
    const read = paired ? order.consume : (order.stream ?? order.read);
    let bins;
    let span;
    for (let base = 0; base < order.length; base += block.length) {
      const fit = Math.floor(workspace.capacity / PAGE_BYTES) * items;
      if (!bins && size > fit) {
        span = Math.max(fit, Math.ceil(size / (64 * items)) * items);
        bins = [];
      }
      const count = Math.min(block.length, order.length - base);
      read.call(order, base, block, count);
      for (let i = 0; i < count; i += stride) {
        const row = block[i];
        const target = paired ? block[i + 1] : base + i + 1;
        if (bins) {
          const b = Math.floor((row - first) / span);
          bins[b] ??= new IndexArray(workspace);
          bins[b].push(row);
          bins[b].push(target);
        } else targets.set(row, target);
      }
      if (!paired) completed += count;
      if (!bins) completed += count / stride;
      progress?.update(completed);
    }
    if (paired) order.dispose();
    if (!bins) return;
    for (let b = 0; b < bins.length; b++) {
      if (bins[b])
        fill(bins[b], first + b * span, Math.min(span, size - b * span), true);
    }
  }

  fill(indices, 0, rows, false);
  progress?.finish();
}

// Gathers columns into the order of `indices`: row indices[i] of a column with
// `rows` rows becomes row i. Each output window is
// filled while the column is read in order, so a column larger than the cache
// costs a few sequential passes instead of a page load per row.
export class Permutation {
  constructor(workspace, indices, rows, label) {
    this.workspace = workspace;
    this.length = indices.length;
    this.rows = rows;
    this.block = new Uint32Array(16384);
    this.targets = new IndexArray(workspace);
    invert(indices, rows, this.targets, this.block, label);
  }

  // Returns `source` gathered into a new column, and disposes `source`. The
  // output window's pages stay cached while source blocks are copied into it.
  // A supplied pool copies resident rows in parallel. The output spreads
  // over as many files as `source`.
  // With `words`, rows are copied as 32-bit words, which keeps any bits of
  // floats, and the output has word views; see PagedArray.at(). `visit` is
  // called with the output and each window's rows [start, end) once they are
  // in place, while their pages are still cached. With `keep`, `source` is
  // left intact.
  apply(
    source,
    stride,
    pool,
    { words = false, label, visit, keep = false } = {},
  ) {
    const output = new PagedArray(
      this.workspace,
      source.Type,
      this.length * stride,
    );
    output.wordView = words;
    if (pool) {
      output.share(source.stripes);
      source.share();
    } else output.stripes = source.stripes;
    const rowBytes = stride * source.Type.BYTES_PER_ELEMENT;
    const span = !words && bucketSpan(this, rowBytes);
    if (span)
      return bucketOrder(
        this,
        source,
        output,
        stride,
        span,
        keep,
        visit,
        label,
      );

    const record = words ? new Uint32Array(stride) : new source.Type(stride);
    const targets = pool?.nodes ?? this.block;
    const later = pool?.later;
    const pages = Math.floor(this.workspace.capacity / PAGE_BYTES);
    const targetBytes = targets.BYTES_PER_ELEMENT;
    const block = Math.min(
      later?.length ?? targets.length,
      Math.max(
        1,
        Math.floor((pages * PAGE_BYTES) / 8 / (rowBytes + targetBytes)),
      ),
    );
    // Workers need a source batch in the cache. The main thread reads only
    // the current row. Each range can start partway through a page.
    const reserved =
      Math.ceil(((pool ? block : 1) * rowBytes) / PAGE_BYTES) +
      Math.ceil((block * targetBytes) / PAGE_BYTES) +
      3;
    const room = () =>
      Math.floor(this.workspace.capacity / PAGE_BYTES) - reserved;
    const progress = label && new Progress(label, 1);
    // Each block's remaining targets lie in [nextTarget, high). Advancing
    // its lower bound keeps track of rows copied before a window shrinks.
    const nextTarget = new Float64Array(Math.ceil(this.rows / block));
    const high = new Float64Array(nextTarget.length);
    for (let start = 0, end, done = 0; start < this.length; start = end) {
      const firstPage = Math.floor((start * stride) / output.items);
      // The end of the rows that lie in `count` pages from the first.
      const within = (count) =>
        Math.max(
          start + 1,
          Math.floor(((firstPage + count) * output.items) / stride),
        );
      // A window is the whole pages that fit now. A sixty-fourth of them
      // stays free, for what `visit` writes and so that eviction finds a
      // page without passing every pinned one.
      const fit = room();
      end = Math.min(this.length, within(fit - Math.max(16, fit >>> 6)));
      // Progress takes the windows left to be as long as this one.
      const windows = done + Math.ceil((this.length - start) / (end - start));
      output.pinned = [
        firstPage,
        Math.floor((end * stride - 1) / output.items) + 1,
      ];
      if (pool) output.load(start * stride, end * stride, true);
      for (let base = 0; base < this.rows; base += block) {
        const b = base / block;
        const begin = Math.max(start, nextTarget[b]);
        if (start && (begin >= end || high[b] <= begin)) continue;
        const count = Math.min(block, this.rows - base);
        const sourceStart = base * stride;
        const sourceEnd = (base + count) * stride;
        // A window that no longer fits ends early. The blocks before this
        // one keep the rows they have put past its new end.
        const fits = within(room() - 16);
        if (fits < end) {
          end = fits;
          output.pinned[1] = Math.floor((end * stride - 1) / output.items) + 1;
          if (begin >= end) continue;
        }
        this.targets.read(base, targets, count);
        if (!start) {
          nextTarget[b] = Number.POSITIVE_INFINITY;
          for (let i = 0; i < count; i++)
            if (targets[i]) {
              nextTarget[b] = Math.min(nextTarget[b], targets[i] - 1);
              high[b] = Math.max(high[b], targets[i]);
            }
          if (nextTarget[b] >= end) {
            if (high[b] === 0 && !keep) source.discard(sourceStart, sourceEnd);
            continue;
          }
        }
        if (pool) {
          source.load(sourceStart, sourceEnd);
          pool.copy(source, output, stride, count, base, begin, end, words);
        }
        nextTarget[b] = end;
        for (let i = 0; i < count; i++) {
          if (later && !later[i]) continue;
          const target = targets[i] - 1;
          if (target < begin || target >= end) continue;
          const from = (base + i) * stride;
          const to = target * stride;
          if (!words) {
            source.read(from, record);
            output.write(to, record);
            continue;
          }
          // Rows of words lie within a page.
          const values = source.at(from).words;
          for (let d = 0; d < stride; d++)
            record[d] = values[(from & source.mask) + d];
          const out = output.at(to, true).words;
          for (let d = 0; d < stride; d++)
            out[(to & output.mask) + d] = record[d];
        }
        // No later window uses this block once its last target is in place:
        // dropped here, its pages are not written back when the cache is full.
        if (high[b] <= end && !keep) source.discard(sourceStart, sourceEnd);
        progress?.update((done + (base + count) / this.rows) / windows);
      }
      visit?.(output, start, end);
      done++;
    }
    output.pinned = [0, 0];
    if (!keep) source.dispose();
    progress?.finish();
    return output;
  }

  dispose() {
    this.targets.dispose();
  }
}
