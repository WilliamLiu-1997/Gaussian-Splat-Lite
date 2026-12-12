import type { GaussianSplatRenderer } from "./GaussianSplatRenderer.js";
import type { SplatAccumulator } from "./SplatAccumulator.js";

export declare class CpuSortPipeline {
  constructor(owner: GaussianSplatRenderer);
  update(
    frame: Parameters<SplatAccumulator["updateMeshes"]>[0] & {
      insideDraw: boolean;
    },
    automatic: boolean,
  ): Promise<void>;
  dispose(): void;
}
