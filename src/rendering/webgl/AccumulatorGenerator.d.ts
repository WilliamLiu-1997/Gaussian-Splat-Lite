import type * as THREE from "three";
import type { SplatModifierProgram } from "../SplatModifierPrograms.js";
import type { GaussianSplatCompatibleRenderer } from "../rendererUtils.js";
import type { Uniforms } from "../uniforms.js";
/** Stochastic rendering stores per-Splat seeds in a third, R32UI attachment. */
export declare function createWebGLAccumulatorTarget(
  width: number,
  height: number,
  depth: number,
  needsSeeds: boolean,
): THREE.WebGLArrayRenderTarget;
/** The generate material for one output format, from a modifier program if given. */
export declare function getWebGLGenerateMaterial(
  needsSeeds: boolean,
  modifier?: SplatModifierProgram | null,
): THREE.RawShaderMaterial;
export declare function generateWebGLAccumulator(
  options: AccumulatorRenderOptions<THREE.WebGLRenderer>,
  material: THREE.RawShaderMaterial,
): void;
export type AccumulatorRenderOptions<
  Renderer extends
    GaussianSplatCompatibleRenderer = GaussianSplatCompatibleRenderer,
> = {
  renderer: Renderer;
  target: THREE.WebGLArrayRenderTarget;
  base: number;
  count: number;
};
/** Draw row-aligned ranges into array layers with either WebGL renderer API. */
export declare function renderAccumulatorLayers(
  { renderer, target, base, count }: AccumulatorRenderOptions,
  uniforms: Uniforms,
  draw: () => void,
): void;
