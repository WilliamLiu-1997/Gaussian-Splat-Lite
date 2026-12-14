import type * as THREE from "three";
import type { SplatMaterialOptions } from "../backend.js";
import type { Uniforms } from "../uniforms.js";
/** Classic WebGL draw materials. */
export declare class WebGLSplatBackend {
  readonly renderer: THREE.WebGLRenderer;
  readonly kind = "webgl";
  readonly sortedMaterial: THREE.ShaderMaterial;
  readonly stochasticMaterial: THREE.ShaderMaterial;
  constructor(
    renderer: THREE.WebGLRenderer,
    uniforms: Uniforms,
    options: SplatMaterialOptions,
  );
  selectMaterial(stochastic: boolean): THREE.ShaderMaterial;
  dispose(): void;
}
