import type { ReorderedSplatResult, SplatResult } from "../data/defines.js";
/** Reorder packed attributes and bounds, retaining both directions of the permutation. */
export declare function reorderSplats(
  data: SplatResult,
  options?: {
    boundsBlocks?: Float32Array;
    onProgress?: (loaded: number, total: number) => void;
  },
): asserts data is ReorderedSplatResult;
/** Restore packed chunk file order bit for bit; discard unused sort centers. */
export declare function restoreSplatOrder(data: SplatResult): void;
