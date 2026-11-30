import type { WebGPURenderer } from "three/webgpu";
import type { SplatModifierStack } from "../SplatModifierStack.js";
import type { Uniforms } from "../uniforms.js";
import type { AccumulatorRenderOptions } from "../webgl/AccumulatorGenerator.js";

/**
 * Rasterizes Splat records, and for stochastic targets stable sampling seeds,
 * into integer arrays.
 */
export declare class WebGLFallbackAccumulatorGenerator {
  readonly uniforms: Uniforms;
  private readonly material;
  private readonly quad;
  constructor(needsSeeds: boolean, modifier?: SplatModifierStack | null);
  generate(options: AccumulatorRenderOptions<WebGPURenderer>): void;
  dispose(): void;
}
