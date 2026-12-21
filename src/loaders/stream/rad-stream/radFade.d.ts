import type { RadStreamSourceMetadata } from "./RadStreamLoader.js";
import type { RadChunkedCut, RadLodSelection } from "./radLod.js";
export type RadFade = {
  indices: Uint32Array;
  fades: Uint8Array;
};
export type RadStreamSourceCut = RadChunkedCut & { fades?: Uint8Array };
export type RadStreamSelection = Omit<RadLodSelection, "sources"> & {
  selectionId: number;
  sources: RadStreamSourceCut[];
  hasSelectedSplats: boolean;
  /** Source ID / local chunk pairs whose displayed records changed. */
  changedChunks: Uint32Array;
};
/** Compare sorted cuts and build their optional fade union in one pass. Allocate
 * the union only after a difference, so unchanged decisions allocate no fade. */
export declare function prepareRadFade(
  meta: RadStreamSourceMetadata["header"]["meta"],
  previous: Uint32Array,
  next: Uint32Array,
  enableFade: boolean,
): { changedChunks: Uint32Array; fade?: RadFade };
