import type * as THREE from "three";
import type { SplatMesh } from "../../scene/SplatMesh.js";
import type { GaussianSplatCompatibleRenderer } from "../rendererUtils.js";
import type { SplatAccumulator } from "../SplatAccumulator.js";
import type { Uniforms } from "../uniforms.js";

export interface SplatPickOptions {
  /** World-space ray with a nonzero direction. */
  ray: THREE.Ray;
  /** Closest hit distance along the ray. Defaults to 0. */
  near?: number;
  /** Farthest hit distance along the ray. Defaults to Infinity. */
  far?: number;
  /** Accumulated opacity at the picked surface, in (0, 1]. Defaults to 0.3. */
  pickOpacity?: number;
  /** Only matching models participate, including in depth testing. */
  filter?: (mesh: SplatMesh) => boolean;
  /** Include rendered attributes, source index and loaded Blind fields. Defaults to false. */
  includeSplat?: boolean;
}
export interface SplatPickPointsOptions
  extends Omit<SplatPickOptions, "ray" | "near" | "far"> {
  camera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  /** Normalized device coordinates in [-1, 1], with positive Y up. */
  points: readonly { x: number; y: number }[];
}
export interface SplatPickHit {
  object: SplatMesh;
  /** World position on the ray at the depth of the Splat center. */
  point: THREE.Vector3;
  /** Available when includeSplat is true. Transforms are in world space. */
  splat?: {
    /** Original record index in the file or procedural input. */
    index: number;
    /** Decoded source fields when Blind data is loaded. */
    blind?: Record<string, number>;
    center: THREE.Vector3;
    scales: THREE.Vector3;
    quaternion: THREE.Quaternion;
    /** View-dependent color after SH shading, edits and shader modifiers. */
    color: THREE.Color;
    opacity: number;
    shapeAmount: number;
  };
}

export declare class SplatPicker {
  constructor(
    renderer: GaussianSplatCompatibleRenderer,
    updateView: (camera: THREE.Camera, uniforms: Uniforms) => void,
  );
  pick(
    display: SplatAccumulator,
    options: SplatPickOptions,
  ): Promise<SplatPickHit | null>;
  pickPoints(
    display: SplatAccumulator,
    options: SplatPickPointsOptions,
  ): Promise<(SplatPickHit | null)[]>;
  shrinkResources(): void;
  dispose(): void;
}
