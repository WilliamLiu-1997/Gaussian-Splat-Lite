import type { NodeMaterial, QuadMesh, WebGPURenderer } from "three/webgpu";
import type { SplatModifierProgram } from "../SplatModifierPrograms.js";
import type { Uniforms } from "../uniforms.js";
import type { AccumulatorRenderOptions } from "../webgl/AccumulatorGenerator.js";

/**
 * Rasterizes Splat records, and for stochastic targets stable sampling seeds,
 * into integer arrays.
 */
export declare class WebGLFallbackAccumulatorGenerator {
  readonly uniforms: Uniforms;
  readonly material: NodeMaterial;
  readonly quad: QuadMesh;
  constructor(
    needsSeeds: boolean,
    modifierProgram?: SplatModifierProgram | null,
  );
  generate(options: AccumulatorRenderOptions<WebGPURenderer>): void;
  dispose(): void;
}
/** A modifier program's generator for one output format. */
export declare function getFallbackModifierGenerator(
  needsSeeds: boolean,
  program: SplatModifierProgram,
): WebGLFallbackAccumulatorGenerator;
