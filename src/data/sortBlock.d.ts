export type SortBlockData = { id: number; centers: Blob };
export declare function createSortBlock(
  centers: Blob | undefined,
  keepCenters?: boolean,
): {
  id: number;
  centers?: Blob;
};
export type SortRange = {
  start: number;
  count: number;
  sortBlock: ReturnType<typeof createSortBlock>;
};
