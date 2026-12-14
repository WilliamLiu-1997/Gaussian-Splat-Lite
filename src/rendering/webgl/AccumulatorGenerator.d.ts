import type * as THREE from "three";
import type { SplatMapping } from "../SplatAccumulator.js";
import type { SplatModifierProgram } from "../SplatModifierPrograms.js";
import type { GaussianSplatCompatibleRenderer } from "../rendererUtils.js";
import type { WebGLFallbackAccumulatorGenerator } from "../webgl-fallback/AccumulatorGenerator.js";
export declare function createWebGLAccumulatorTarget(
  width: number,
  height: number,
  depth: number,
  needsSeeds: boolean,
): THREE.WebGLArrayRenderTarget;
/** The generate material for one output format, from a modifier program if given. */
export declare function getWebGLGenerateMaterial(
  needsSeeds: boolean,
  program?: SplatModifierProgram | null,
): THREE.RawShaderMaterial;
/** Boundary rows may be shared. The fragment shader discards neighboring entries. */
export declare function renderAccumulatorRange(
  renderer: GaussianSplatCompatibleRenderer,
  target: THREE.WebGLArrayRenderTarget,
  entry: SplatMapping,
  generator: THREE.RawShaderMaterial | WebGLFallbackAccumulatorGenerator,
): void;
