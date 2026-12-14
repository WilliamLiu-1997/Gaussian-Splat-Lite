import type * as THREE from "three";
import type { StorageBufferAttribute } from "three/webgpu";
import type { SplatPickReader } from "../../data/Splats.js";
import type { GaussianSplatCompatibleRenderer } from "../rendererUtils.js";
import type { SplatModifierProgram } from "../SplatModifierPrograms.js";
import type { Uniforms } from "../uniforms.js";
import type { SplatPickHit } from "./SplatPicker.js";

export declare const PICK_WORDS = 17;
export declare function readPickedSplat(
  data: DataView,
  offset: number,
  origin: THREE.Vector3,
  source: ReturnType<SplatPickReader["read"]>,
): NonNullable<SplatPickHit["splat"]>;
export declare function attributeMaterial(
  renderer: GaussianSplatCompatibleRenderer,
  textures: THREE.Texture[],
  coords?: THREE.DataTexture | StorageBufferAttribute,
  uniforms?: Uniforms,
  program?: SplatModifierProgram,
): THREE.Material;
