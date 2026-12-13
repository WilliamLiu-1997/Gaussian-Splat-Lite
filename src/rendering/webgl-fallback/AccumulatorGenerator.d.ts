import type { NodeMaterial, QuadMesh } from "three/webgpu";
import type { SplatModifierProgram } from "../SplatModifierPrograms.js";
import type { Uniforms } from "../uniforms.js";

/**
 * Rasterizes Splat records, and for stochastic targets stable sampling seeds,
 * into integer textures.
 */
export declare class WebGLFallbackAccumulatorGenerator {
  readonly uniforms: Uniforms;
  readonly material: NodeMaterial;
  readonly quad: QuadMesh;
  constructor(
    needsSeeds: boolean,
    modifierProgram?: SplatModifierProgram | null,
  );
  dispose(): void;
}
/** A modifier program's generator for one output format. */
export declare function getFallbackModifierGenerator(
  needsSeeds: boolean,
  program: SplatModifierProgram,
): WebGLFallbackAccumulatorGenerator;
