export declare function radIndexWordCount(count: number): number;
export declare function packRadIndices(
  indices: Uint32Array,
): Uint32Array<ArrayBuffer>;
export declare function readRadIndex(words: Uint32Array, index: number): number;
export declare function lowerBoundRadIndex(
  words: Uint32Array,
  count: number,
  value: number,
): number;
