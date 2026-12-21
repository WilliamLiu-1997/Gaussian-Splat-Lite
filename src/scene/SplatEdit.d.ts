import * as THREE from "three";
import type { SplatBlindField } from "../data/defines.js";
import type { SplatEditBlind } from "./SplatEditBlind.js";
import type { SplatEditBlindField } from "./SplatEditBlindField.js";
export declare enum SplatEditSdfType {
  ALL = "all",
  PLANE = "plane",
  SPHERE = "sphere",
  BOX = "box",
  ELLIPSOID = "ellipsoid",
  CYLINDER = "cylinder",
  CAPSULE = "capsule",
  INFINITE_CONE = "infinite_cone",
}
/** RGBA-only operations supported by the edit pipeline. */
export declare enum SplatEditRgbaBlendMode {
  MULTIPLY_RGBA = "multiply_rgba",
  SET_RGBA = "set_rgba",
  ADD_RGBA = "add_rgba",
}
/** @internal Edit group flag shared with the generate shaders. */
export declare const EDIT_BLIND: number;
/** @internal Texel of each row that holds an edit; texels 0-5 hold a selection. */
export declare const EDIT_TEXEL: number;

export type SplatEditSdfColor = {
  r?: number;
  g?: number;
  b?: number;
};
export type SplatEditSdfOptions = {
  type?: SplatEditSdfType;
  invert?: boolean;
  opacity?: number;
  color?: SplatEditSdfColor;
  radius?: number;
};
/** A signed-distance shape carrying optional color and opacity channels. */
export declare class SplatEditSdf extends THREE.Object3D {
  type: SplatEditSdfType;
  invert: boolean;
  opacity?: number;
  color: SplatEditSdfColor;
  radius: number;
  constructor(options?: SplatEditSdfOptions);
}
export type SplatEditOptions = {
  name?: string;
  rgbaBlendMode?: SplatEditRgbaBlendMode;
  /** Smooth transitions between spatial SDF shapes. */
  sdfSmooth?: number;
  softEdge?: number;
  invert?: boolean;
  sdfs?: SplatEditSdf[];
};
/** An ordered RGBA operation evaluated over spatial SDF shapes. */
export declare class SplatEdit extends THREE.Object3D {
  ordering: number;
  rgbaBlendMode: SplatEditRgbaBlendMode;
  /** Smooth transitions between spatial SDF shapes. */
  sdfSmooth: number;
  softEdge: number;
  invert: boolean;
  sdfs: SplatEditSdf[] | null;
  static nextOrdering: number;
  constructor(options?: SplatEditOptions);
  addSdf(sdf: SplatEditSdf): void;
  removeSdf(sdf: SplatEditSdf): void;
}
/** @internal */
export type SplatEditGroup =
  | { edit: SplatEdit; selections: SplatEditSdf[] }
  | { edit: SplatEditBlind; selections: SplatEditBlindField[] };
/** @internal Encodes SDF geometry/RGBA and edit operations as one integer texture. */
export declare class SplatEditTexture {
  hasBlind: boolean;
  numSdfs: number;
  private data;
  texture?: THREE.DataTexture;
  numEdits: number;
  dispose(): void;
  update(
    groups: SplatEditGroup[],
    coordinateOrigin?: THREE.Vector3,
    shrinkResources?: boolean,
    blindFields?: SplatBlindField[][],
  ): {
    updated: boolean;
  };
  private ensureCapacity;
  private encodeEdit;
  private encodeSdf;
  private setUint;
  private setFloat;
  static emptyTexture: THREE.DataTexture;
}
