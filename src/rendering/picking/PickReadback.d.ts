import type * as THREE from "three";
import type { GaussianSplatCompatibleRenderer } from "../rendererUtils.js";
import type { RenderPass } from "../renderPasses.js";
import type { SplatAccumulator, SplatMapping } from "../SplatAccumulator.js";
import type { SplatModifierProgram } from "../SplatModifierPrograms.js";
import type { Uniforms } from "../uniforms.js";

export declare class PickReadback {
  private readonly renderer;
  readonly target: THREE.WebGLRenderTarget;
  constructor(renderer: GaussianSplatCompatibleRenderer, uniforms: Uniforms);
  warmupPasses(program?: SplatModifierProgram): RenderPass[];
  private bind;
  begin(count: number): void;
  private clearBuffers;
  shrinkResources(): void;
  private resize;
  private readAttributes;
  read(
    count: number,
    attributes?: {
      display: SplatAccumulator;
      entries: SplatMapping[];
      uniforms: Uniforms;
    },
  ): Promise<DataView>;
  dispose(): void;
}
