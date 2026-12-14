import type * as THREE from "three";
import type { Uniforms } from "../uniforms.js";
import type { PickReadback } from "./PickReadback.js";
import type { SplatPickPointsOptions } from "./SplatPicker.js";

export declare const SHORT_EDGE = 1024;
export declare function preparePoints(
  options: SplatPickPointsOptions,
  uniforms: Uniforms,
  readback: PickReadback,
): ((index: number, depth: number) => THREE.Vector3 | null) | null;
