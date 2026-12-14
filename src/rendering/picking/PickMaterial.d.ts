import type * as THREE from "three";
import type { GaussianSplatCompatibleRenderer } from "../rendererUtils.js";
import type { SplatModifierProgram } from "../SplatModifierPrograms.js";
import type { Uniforms } from "../uniforms.js";

export declare function createPickMaterial(
  renderer: GaussianSplatCompatibleRenderer,
  uniforms: Uniforms,
  single: boolean,
  program?: SplatModifierProgram,
): THREE.Material;
