import type { Color, Matrix3, Matrix4, Vector2, Vector3, Vector4 } from "three";
import type { SplatModifierStack } from "./SplatModifierStack.js";

export declare function checkUniformName(name: string): void;

export type SplatParameterValue =
  | number
  | boolean
  | Vector2
  | Vector3
  | Vector4
  | Color
  | Matrix3
  | Matrix4;

export declare class SplatParameters {
  readonly values: Record<string, SplatParameterValue>;
  readonly stacks: Set<SplatModifierStack>;
  readonly source: SplatParameters | null;
  inherit(source: SplatParameters): void;
  get(name: string): SplatParameterValue | undefined;
  delete(name: string): boolean;
  private invalidate;
  set(name: string, value: SplatParameterValue): boolean;
}
