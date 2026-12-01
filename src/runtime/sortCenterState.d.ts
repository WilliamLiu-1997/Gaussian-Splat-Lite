type SortBuffer = Float32Array | Uint32Array;
type SortMeshRange = {
  block: number;
  count: number;
  update?: boolean;
  /** RAD only: where this range starts in the mesh's index buffer, and its page's first slot. */
  start?: number;
  pageStart?: number;
};
export type SortCenterState = {
  uploads: { id: number; data: SortBuffer }[];
  meshes: {
    id: number;
    base: number;
    matrix?: number[];
    /** RAD only: ID of the buffer holding the view's selected indices. */
    indices?: number;
    ranges?: SortMeshRange[];
  }[];
};
export declare function setSortCenterState(
  state: SortCenterState,
): { id: number; data: SortBuffer }[];
export declare function copySortData(ids: number[]): (SortBuffer | undefined)[];
export {};
