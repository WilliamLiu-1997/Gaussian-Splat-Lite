import type { SortBlockData } from "../data/sortBlock.js";
type SortMeshRange = {
  block: number;
  count: number;
  update?: boolean;
  indices?: Blob;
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
): Promise<number[]>;
export {};
