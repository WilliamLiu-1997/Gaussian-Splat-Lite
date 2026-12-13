import type { GaussianSplatRenderer } from "../GaussianSplatRenderer.js";
import type { SplatFrame } from "../SplatAccumulator.js";

export declare class WebGLSortPipeline {
  constructor(owner: GaussianSplatRenderer);
  readonly waitingForDraw: boolean;
  update(
    frame: SplatFrame & { insideDraw: boolean },
    automatic: boolean,
  ): Promise<void>;
  dispose(): void;
}
