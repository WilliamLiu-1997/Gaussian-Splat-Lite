import type { SplatWorker } from "../runtime/SplatWorker.js";
import type { SplatAccumulator } from "./SplatAccumulator.js";
/** Snapshots mesh layouts and transfers each source block once per sort worker. */
export declare class SortCenterCache {
  useDecodedCenters: boolean;
  private meshes;
  private blocks;
  dispose(): void;
  upload(
    mapping: SplatAccumulator["mapping"],
    worker: SplatWorker,
  ): Promise<void>;
}
