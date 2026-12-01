import { morton_reorder } from "gaussian-splat-rs";
import { SPLAT_BOUNDS_BLOCK_SIZE } from "../data/defines.js";
import { SH_KEYS } from "../data/splatData.js";
import { wasmCall } from "../runtime/wasmCall.js";
/** Keep both directions of the record permutation when preparing Morton storage. */
export function reorderSplats(
  data,
  { boundsBlocks, onProgress, sortCenterBuffer } = {},
) {
  const { numSplats, splatArrays } = data;
  const storageOrder = new Uint32Array(numSplats);
  const inputToStorage = new Uint32Array(numSplats);
  const centerBounds = new Float32Array(6);
  const bounds = new Float32Array(6);
  const spatialBounds = new Float32Array(
    Math.ceil(numSplats / SPLAT_BOUNDS_BLOCK_SIZE) * 6,
  );
  const arrays = [...splatArrays];
  for (const key of SH_KEYS) {
    const array = data.extra[key];
    if (array) arrays.push(array);
  }
  const sortCenters = sortCenterBuffer ?? new Float32Array(numSplats * 3);
  wasmCall(() =>
    morton_reorder(
      numSplats,
      arrays,
      sortCenters,
      storageOrder,
      centerBounds,
      bounds,
      boundsBlocks,
      spatialBounds,
      [
        data.extra.shLabels,
        ...(data.extra.blind ?? []).map(({ data }) => data),
      ].filter(Boolean),
      onProgress,
      inputToStorage,
    ),
  );
  // Every sort worker can read this generation, including after a worker reset.
  data.sortCenterBlob = new Blob([sortCenters]);
  data.sortCenters = sortCenters;
  data.storageOrder = storageOrder;
  data.inputToStorage = inputToStorage;
  data.centerOnlyBoundingBox = centerBounds;
  data.boundingBox = bounds;
  data.spatialBounds = spatialBounds;
}
/** Restore packed chunk records to file order before extracting regions. */
export function restoreSplatOrder(data) {
  const { numSplats, splatArrays, storageOrder } = data;
  data.spatialBounds = undefined;
  data.sortCenterBlob = undefined;
  data.sortCenters = undefined;
  if (!storageOrder) return;
  const order = data.inputToStorage;
  const [splat0, splat1] = splatArrays;
  const scratch = new Uint32Array(numSplats * 4);
  const permute = (array, stride = 4) => {
    for (let i = 0; i < numSplats; i++) {
      const source = order[i] * stride;
      for (let component = 0; component < stride; component++)
        scratch[i * stride + component] = array[source + component];
    }
    array.set(scratch.subarray(0, numSplats * stride));
  };
  permute(splat0);
  permute(splat1);
  for (const key of SH_KEYS) {
    const array = data.extra[key];
    if (array) permute(array);
  }
  if (data.extra.shLabels) permute(data.extra.shLabels, 1);
  for (const { data: array } of data.extra.blind ?? []) permute(array, 1);
  data.storageOrder = undefined;
  data.inputToStorage = undefined;
}
