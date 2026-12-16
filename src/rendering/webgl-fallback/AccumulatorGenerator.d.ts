import type { BufferGeometry, Mesh } from "three";
import type { NodeMaterial } from "three/webgpu";
import type { SplatModifierProgram } from "../SplatModifierPrograms.js";
import type { Uniforms } from "../uniforms.js";

/** Rasterizes Splat records and sort depths into integer textures. */
export declare class WebGLFallbackAccumulatorGenerator {
  pendingProgram: SplatModifierProgram | null;
  readonly uniforms: Uniforms;
  readonly mesh: Mesh<BufferGeometry, NodeMaterial>;
  constructor(
    needsSeeds: boolean,
    modifierProgram?: SplatModifierProgram | null,
  );
  dispose(): void;
}
