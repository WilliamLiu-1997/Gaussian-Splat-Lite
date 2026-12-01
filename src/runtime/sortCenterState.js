import { set_sort_center_state } from "gaussian-splat-rs";
import { wasmCall } from "./wasmCall.js";

let blocks = new Map();
let meshes = new Map();
let freeRangeIds = [];
let nextRangeId = 0;

async function readSelectedCenters(
  source,
  { count, indices: selection, pageStart },
) {
  const indices = selection && new Uint32Array(await selection.arrayBuffer());
  // RAD indices are sorted and unique. Read only the span containing this cut.
  const first = indices && count ? indices[0] - pageStart : 0;
  const end = indices && count ? indices[count - 1] - pageStart + 1 : count;
  const centers = new Float32Array(
    await source.slice(first * 12, end * 12).arrayBuffer(),
  );
  if (end - first === count) return centers;
  const selected = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const offset = (indices[i] - pageStart - first) * 3;
    selected[i * 3] = centers[offset];
    selected[i * 3 + 1] = centers[offset + 1];
    selected[i * 3 + 2] = centers[offset + 2];
  }
  return selected;
}

export async function setSortCenterState({ meshes: updates, blockUploads }) {
  const activeBlocks = new Map();
  for (const { id, centers } of blockUploads) activeBlocks.set(id, centers);

  const active = new Map();
  const free = freeRangeIds.slice();
  let nextId = nextRangeId;
  const ids = [];
  const bases = [];
  const counts = [];
  const centerIndices = [];
  const centers = [];
  const matrixIndices = [];
  const matrices = [];

  for (const update of updates) {
    const previous = meshes.get(update.id);
    const matrix = update.matrix ?? previous.matrix;
    let ranges = previous?.ranges;
    if (update.ranges) {
      ranges = new Map();
      for (const range of update.ranges) {
        const id =
          previous?.ranges.get(range.block)?.id ?? free.pop() ?? nextId++;
        if (range.update) {
          centerIndices.push(ids.length + ranges.size);
          centers.push(
            readSelectedCenters(
              activeBlocks.get(range.block) ?? blocks.get(range.block),
              range,
            ),
          );
        }
        ranges.set(range.block, { id, count: range.count });
      }
    }
    active.set(update.id, { ranges, matrix });
    let base = update.base;
    for (const [block, range] of ranges) {
      if (update.matrix || !previous.ranges.has(block)) {
        matrixIndices.push(ids.length);
        matrices.push(...matrix);
      }
      if (!activeBlocks.has(block)) activeBlocks.set(block, blocks.get(block));
      ids.push(range.id);
      bases.push(base);
      counts.push(range.count);
      base += range.count;
    }
  }

  const resolvedCenters = await Promise.all(centers);
  wasmCall(() =>
    set_sort_center_state(
      Uint32Array.from(centerIndices),
      resolvedCenters,
      Uint32Array.from(matrixIndices),
      Float64Array.from(matrices),
      Uint32Array.from(ids),
      Uint32Array.from(bases),
      Uint32Array.from(counts),
    ),
  );
  for (const [id, previous] of meshes) {
    const ranges = active.get(id)?.ranges;
    if (ranges === previous.ranges) continue;
    for (const [block, range] of previous.ranges)
      if (!ranges?.has(block)) free.push(range.id);
  }
  meshes = active;
  freeRangeIds = free;
  nextRangeId = nextId;

  const released = [];
  for (const id of blocks.keys()) if (!activeBlocks.has(id)) released.push(id);
  blocks = activeBlocks;
  return released;
}
