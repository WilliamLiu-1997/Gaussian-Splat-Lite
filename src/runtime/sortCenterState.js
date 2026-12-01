import { set_sort_center_state } from "gaussian-splat-rs";
import { wasmCall } from "./wasmCall.js";

// Block XYZ and RAD index buffers by ID. Each is returned once nothing uses it.
let buffers = new Map();
let meshes = new Map();
let freeRangeIds = [];
let nextRangeId = 0;

function selectCenters(centers, { count, start, pageStart }, indices) {
  if (!indices) return centers.subarray(0, count * 3);
  // RAD indices are sorted and unique: a contiguous run needs no gathering.
  const first = indices[start] - pageStart;
  if (indices[start + count - 1] - indices[start] + 1 === count)
    return centers.subarray(first * 3, (first + count) * 3);

  const selected = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const offset = (indices[start + i] - pageStart) * 3;
    selected[i * 3] = centers[offset];
    selected[i * 3 + 1] = centers[offset + 1];
    selected[i * 3 + 2] = centers[offset + 2];
  }
  return selected;
}

export function setSortCenterState({ meshes: updates, uploads }) {
  const activeBuffers = new Map();
  for (const { id, data } of uploads) activeBuffers.set(id, data);
  const keep = (id) => {
    if (!activeBuffers.has(id)) activeBuffers.set(id, buffers.get(id));
    return activeBuffers.get(id);
  };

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
    let indices = previous?.indices;
    if (update.ranges) {
      indices = update.indices;
      ranges = new Map();
      for (const range of update.ranges) {
        const id =
          previous?.ranges.get(range.block)?.id ?? free.pop() ?? nextId++;
        if (range.update) {
          centerIndices.push(ids.length + ranges.size);
          centers.push(
            selectCenters(
              keep(range.block),
              range,
              indices === undefined ? undefined : keep(indices),
            ),
          );
        }
        ranges.set(range.block, { id, count: range.count });
      }
    }
    active.set(update.id, { ranges, matrix, indices });
    if (indices !== undefined) keep(indices);
    let base = update.base;
    for (const [block, range] of ranges) {
      if (update.matrix || !previous.ranges.has(block)) {
        matrixIndices.push(ids.length);
        matrices.push(...matrix);
      }
      keep(block);
      ids.push(range.id);
      bases.push(base);
      counts.push(range.count);
      base += range.count;
    }
  }

  wasmCall(() =>
    set_sort_center_state(
      Uint32Array.from(centerIndices),
      centers,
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
  for (const [id, data] of buffers)
    if (!activeBuffers.has(id)) released.push({ id, data });
  buffers = activeBuffers;
  return released;
}

/** Copies for another renderer's sort worker; undefined for a buffer not held here. */
export function copySortData(ids) {
  return ids.map((id) => buffers.get(id)?.slice());
}
