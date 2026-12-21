import type * as THREE from "three";
import type { Uniforms } from "../uniforms.js";
import type { SplatPickPointsOptions } from "./SplatPicker.js";

export declare const SHORT_EDGE = 1024;
export declare const PICK_TRIALS = 256;
export declare const PICK_BATCH_SIZE = 128;
export declare const PICK_BINS = 64;
interface PickPixel {
  x: number;
  y: number;
  index: number;
  row: number;
}
export declare function preparePoints(
  camera: SplatPickPointsOptions["camera"],
  points: SplatPickPointsOptions["points"],
  start: number,
  uniforms: Uniforms,
): {
  pixels: PickPixel[];
  count: number;
  pointAt: (pixel: PickPixel, depth: number) => THREE.Vector3;
} | null;

export {};
