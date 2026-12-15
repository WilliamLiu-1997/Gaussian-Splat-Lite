import type * as THREE from "three";
import type { GaussianSplatCompatibleRenderer } from "../rendererUtils.js";
import type { SplatMapping } from "../SplatAccumulator.js";
import type { SplatModifierProgram } from "../SplatModifierPrograms.js";
import type { Uniforms } from "../uniforms.js";

export interface WebGLGenerator {
  readonly uniforms: Uniforms;
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  pendingProgram: SplatModifierProgram | null;
  dispose(): void;
}

export declare function createWebGLAccumulatorTarget(
  width: number,
  height: number,
  depth: number,
  needsSeeds: boolean,
): THREE.WebGLArrayRenderTarget;
/** Warmup and both accumulators share a generator for each output format. */
export declare function getWebGLGenerator(
  renderer: GaussianSplatCompatibleRenderer,
  needsSeeds: boolean,
  program: SplatModifierProgram,
): WebGLGenerator;
/** Boundary rows may be shared. The fragment shader discards neighboring entries. */
export declare function renderAccumulatorRange(
  renderer: GaussianSplatCompatibleRenderer,
  target: THREE.WebGLArrayRenderTarget,
  entry: SplatMapping,
  generator: WebGLGenerator,
): void;
