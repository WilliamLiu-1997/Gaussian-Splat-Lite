import {
  RAD_PAGE_SIZE,
  RAD_POOL_PAGE_COUNT,
  SPLAT_BOUNDS_BLOCK_SIZE,
} from "../../../data/defines.js";
import { getSplatTextureBytes } from "../../../data/splatData.js";
/** Conservative page reservations at the storage SH degree. */
export function radPageCosts(numSh, indexedSh = false) {
  const splatBytes = getSplatTextureBytes(1, numSh, indexedSh);
  const boundsBlocks = RAD_PAGE_SIZE / SPLAT_BOUNDS_BLOCK_SIZE;
  const gpu = RAD_PAGE_SIZE * (splatBytes + 4 + 0.25) + 16;
  // Allow for padded indices and overlapping selections.
  const cpuHeadroom = RAD_PAGE_SIZE * 4;
  // XYZ and its immutable snapshot. Reserved on every backend, like the
  // sort indices below, so the page budget does not depend on the renderer.
  const centerBytes = RAD_PAGE_SIZE * 24;
  return {
    gpu,
    cpu:
      gpu +
      RAD_PAGE_SIZE * 36 +
      boundsBlocks * 72 +
      2 * (48 + 4) +
      cpuHeadroom +
      centerBytes +
      RAD_PAGE_SIZE * 8,
    pending:
      RAD_PAGE_SIZE * (splatBytes + 34) + boundsBlocks * 80 + centerBytes,
  };
}
/** Resident bytes of the whole eight-page pools that hold this many pages. */
export function radPoolBytes(costs, pages = RAD_POOL_PAGE_COUNT) {
  const slots = Math.ceil(pages / RAD_POOL_PAGE_COUNT) * RAD_POOL_PAGE_COUNT;
  return { cpu: slots * costs.cpu, gpu: slots * costs.gpu };
}
/** Resolve validated LOD indices without assuming that chunks are 64K records. */
export function radChunkIndex(meta, index) {
  const size = RAD_PAGE_SIZE;
  const candidate = Math.floor(index / size);
  if (candidate < meta.chunks.length) {
    const range = meta.chunks[candidate];
    if (index >= range.base && index < range.base + range.count)
      return candidate;
  }
  // Header validation guarantees contiguous, ordered spans covering every index.
  let low = 0;
  let high = meta.chunks.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (meta.chunks[middle].base <= index) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}
