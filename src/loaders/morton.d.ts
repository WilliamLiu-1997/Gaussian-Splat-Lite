import type { ReorderedSplatResult, SplatResult } from "../data/defines.js";
/** Reorder packed attributes and bounds, retaining both directions of the permutation. */
export declare function reorderSplats(
  data: SplatResult,
  options?: {
    sortCenterBuffer?: Float32Array;
    boundsBlocks?: Float32Array;
    onProgress?: (loaded: number, total: number) => void;
  },
): asserts data is ReorderedSplatResult;
/** Restore packed chunk records to file order before extracting regions. */
export declare function restoreSplatOrder(data: SplatResult): void;
