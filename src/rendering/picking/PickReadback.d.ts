import type * as THREE from "three";
import type { GaussianSplatCompatibleRenderer } from "../rendererUtils.js";
import type { SplatAccumulator, SplatMapping } from "../SplatAccumulator.js";
import type { Uniforms } from "../uniforms.js";

export declare class PickReadback {
  private readonly renderer;
  readonly maxSize: number;
  readonly target: THREE.WebGLRenderTarget;
  constructor(renderer: GaussianSplatCompatibleRenderer, maxPoints?: number);
  begin(): void;
  resize(
    width: number,
    height: number,
    count: number,
    shrink?: boolean,
  ): Uint32Array;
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
