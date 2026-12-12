import { Progress } from "../progress.js";
import { PAGE_BYTES, readAll } from "./spill.js";

// A page holds complete rows followed by their destination indices.
function batch(Type, stride, count) {
  const bytes = new Uint8Array(PAGE_BYTES);
  return {
    bytes,
    rows: new Type(bytes.buffer, 0, stride * count),
    ids: new Uint32Array(bytes.buffer, PAGE_BYTES - count * 4),
  };
}

// Estimate how many windows revisit a source block. Ordered inputs can skip
// entire blocks and cost less to scan directly.
export function bucketSpan(order, rowBytes) {
  const capacity = order.workspace.capacity;
  const span = Math.floor((capacity * 0.85) / rowBytes);
  // Cap the page buffers at 8 MiB. Short scans cost less than staging.
  if (
    rowBytes + 4 > PAGE_BYTES ||
    order.rows < order.block.length ||
    order.length <= 12 * span ||
    order.length > 128 * span
  )
    return 0;

  const { targets, block, rows } = order;
  let passes = 0;
  for (let i = 0; i < 8; i++) {
    const base = Math.floor((i * (rows - block.length)) / 7);
    targets.stream(base, block);
    let low = order.length;
    let high = 0;
    for (const target of block) {
      if (!target) continue;
      low = Math.min(low, target - 1);
      high = Math.max(high, target);
    }
    passes += Math.max(0, high - low) / span;
  }
  return passes > 8 * 12 ? span : 0;
}

// Large, shuffled permutations would rescan the source for every output window.
// Stage a page per window, then scatter one window at a time into the cache.
export function bucketOrder(
  order,
  source,
  output,
  stride,
  span,
  keep,
  visit,
  label,
) {
  const { workspace, targets, length } = order;
  const progress = label && new Progress(label, order.rows + length);
  const rowBytes = stride * source.Type.BYTES_PER_ELEMENT;
  const block = Math.floor(PAGE_BYTES / (rowBytes + 4));
  const scratch = batch(source.Type, stride, block);
  const batchRows = Math.min(targets.items, Math.floor(1024 ** 2 / rowBytes));
  const ids = new Uint32Array(batchRows);
  const values = new source.Type(batchRows * stride);
  const bins = Array.from({ length: Math.ceil(length / span) }, () => ({
    ...batch(source.Type, stride, block),
    used: 0,
    pages: [],
  }));

  const fd = workspace.file();
  let next = 0;
  for (let base = 0; base < order.rows; base += batchRows) {
    const count = Math.min(batchRows, order.rows - base);
    targets.stream(base, ids, count);
    if (keep) source.stream(base * stride, values, count * stride);
    else source.consume(base * stride, values, count * stride);
    for (let i = 0; i < count; i++) {
      const dest = ids[i] - 1;
      if (dest < 0) continue;
      const bin = bins[Math.floor(dest / span)];
      const at = bin.used * stride;
      bin.ids[bin.used++] = dest;
      for (let k = 0; k < stride; k++)
        bin.rows[at + k] = values[i * stride + k];
      if (bin.used === block) {
        bin.pages.push(next);
        workspace.write(fd, bin.bytes, next);
        workspace.writeBytes += PAGE_BYTES;
        next += PAGE_BYTES;
        bin.used = 0;
      }
    }
    progress?.update(base + count);
  }
  if (!keep) source.dispose();

  function place({ ids, rows }, count) {
    for (let i = 0; i < count; i++) {
      const index = ids[i] * stride;
      const offset = index & output.mask;
      if (offset + stride > output.items)
        output.write(index, rows.subarray(i * stride, (i + 1) * stride));
      else {
        const dst = output.page(index, true);
        for (let k = 0; k < stride; k++) dst[offset + k] = rows[i * stride + k];
      }
    }
  }

  for (let b = 0; b < bins.length; b++) {
    const bin = bins[b];
    const start = b * span;
    let done = start;
    for (const at of bin.pages) {
      readAll(fd, scratch.bytes, at);
      workspace.readBytes += PAGE_BYTES;
      place(scratch, block);
      done += block;
      progress?.update(order.rows + done);
    }
    place(bin, bin.used);
    visit?.(output, start, Math.min(length, start + span));
  }

  workspace.close(fd);
  progress?.finish();
  return output;
}
