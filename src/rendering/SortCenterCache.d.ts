import type { SplatWorker } from "../runtime/SplatWorker.js";
import type { SplatAccumulator } from "./SplatAccumulator.js";
/**
 * Snapshots mesh layouts for one sort worker, which takes each source buffer
 * once and returns it when unused.
 */
export declare class SortCenterCache {
  private meshes;
  private held;
  private worker?;
  private closing?;
  private drop;
  dispose(): void;
  /** Take every buffer back, then end the worker: before a shrink, or with its renderer. */
  close(worker: SplatWorker): Promise<void>;
  upload(
    mapping: SplatAccumulator["mapping"],
    worker: SplatWorker,
  ): Promise<void>;
}
