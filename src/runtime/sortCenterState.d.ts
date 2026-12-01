import type { SortBlockData } from "../data/sortBlock.js";
type SortMeshRange = {
  block: number;
  count: number;
  update?: boolean;
  indices?: Uint32Array | Blob;
  pageStart?: number;
};
export type SortCenterState = {
  blockUploads: SortBlockData[];
  meshes: {
    id: number;
    base: number;
    matrix?: number[];
    ranges?: SortMeshRange[];
  }[];
};
export declare function setSortCenterState(
  state: SortCenterState,
): Promise<{ id: number; xyz?: Float32Array }[]>;
export {};
