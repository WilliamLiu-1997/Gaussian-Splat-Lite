export declare function regionIndexWordCount(
  ranges: ReadonlyMap<number, number>,
  count: number,
): number;
export declare function writeRegionIndices(
  indices: Uint32Array,
  ranges: ReadonlyMap<number, number>,
  count: number,
  compact: boolean,
): void;
export declare function readRegionIndex(
  indices: Uint32Array,
  index: number,
): number;
