import type * as THREE from "three";
import type { SplatMaterialOptions } from "../backend.js";
import type { Uniforms } from "../uniforms.js";
/** Sorted and stochastic variants keep separate programs. */
export declare function createWebGLSplatMaterial(
  capabilities: THREE.WebGLRenderer["capabilities"],
  uniforms: Uniforms,
  options: Omit<
    SplatMaterialOptions,
    "fragmentModifiers" | "fragmentParameters"
  > & {
    fragmentShader: string;
  },
  stochastic: boolean,
): THREE.RawShaderMaterial;
