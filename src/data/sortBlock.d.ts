export type SortBlockData = { id: number; centers: Blob | Float32Array };
export declare function createSortBlock(
  data: { sortCenterBlob?: Blob; sortCenters?: Float32Array },
  keepCenters?: boolean,
): {
  id: number;
  centers?: Blob;
  xyz?: Float32Array;
};
export type SortRange = {
  start: number;
  count: number;
  sortBlock: ReturnType<typeof createSortBlock>;
};
