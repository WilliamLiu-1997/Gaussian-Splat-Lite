import type * as THREE from "three";
import type { SplatModifierStack } from "../SplatModifierStack.js";
import type { GaussianSplatCompatibleRenderer } from "../rendererUtils.js";
import type { Uniforms } from "../uniforms.js";
/** Stochastic draws and seed-reading modifiers share a single R32UI attachment. */
export declare function createWebGLAccumulatorTarget(
  width: number,
  height: number,
  depth: number,
  needsSeeds: boolean,
): THREE.WebGLArrayRenderTarget;
export declare function getWebGLGenerateUniforms(): Uniforms;
export declare function generateWebGLAccumulator(
  options: AccumulatorRenderOptions<THREE.WebGLRenderer>,
): void;
export type AccumulatorRenderOptions<
  Renderer extends
    GaussianSplatCompatibleRenderer = GaussianSplatCompatibleRenderer,
> = {
  renderer: Renderer;
  target: THREE.WebGLArrayRenderTarget;
  base: number;
  count: number;
  modifier?: SplatModifierStack | null;
};
/** Draw row-aligned ranges into array layers with either WebGL renderer API. */
export declare function renderAccumulatorLayers(
  { renderer, target, base, count }: AccumulatorRenderOptions,
  uniforms: Uniforms,
  draw: () => void,
): void;
