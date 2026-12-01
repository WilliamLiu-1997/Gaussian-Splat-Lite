/** A buffer a sort worker takes and later returns; see `SortCenterCache`. */
export type SortData<T extends Float32Array | Uint32Array> = {
  id: number;
  /** Detached while a worker holds it; undefined once discarded or lost. */
  data?: T;
  bytes: number;
  owner?: object;
  borrowers?: Set<object>;
};
export declare function createSortData<T extends Float32Array | Uint32Array>(
  data?: T,
  keep?: boolean,
): SortData<T>;
export declare function sortDataBytes(
  sortData?: SortData<Float32Array | Uint32Array>,
): number;
export declare function unpackSortCenters(
  records: readonly Uint32Array[],
  start: number,
  count: number,
): Float32Array;
export type SortRange = {
  start: number;
  count: number;
  sortBlock: SortData<Float32Array>;
};
