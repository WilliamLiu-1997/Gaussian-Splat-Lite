import type { GaussianSplatRenderer } from "../GaussianSplatRenderer.js";
import type { SplatFrame } from "../SplatAccumulator.js";
import type { TextureLimits } from "../splatLayout.js";

export declare class WebGLSortPipeline {
  constructor(owner: GaussianSplatRenderer);
  readonly limits: TextureLimits;
  readonly waitingForDraw: boolean;
  private warmup;
  update(
    frame: SplatFrame & { insideDraw: boolean },
    automatic: boolean,
  ): Promise<void>;
  dispose(): void;
}
