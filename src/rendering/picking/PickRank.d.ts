import type * as THREE from "three";
import type { GaussianSplatCompatibleRenderer } from "../rendererUtils.js";
import type { Uniforms } from "../uniforms.js";

export declare function createRankMesh(
  renderer: GaussianSplatCompatibleRenderer,
  textures: THREE.Texture[],
  uniforms: Uniforms,
): THREE.Mesh<THREE.InstancedBufferGeometry, THREE.Material>;
