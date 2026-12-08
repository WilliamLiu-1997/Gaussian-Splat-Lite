import type { Color, Matrix3, Matrix4, Vector2, Vector3, Vector4 } from "three";
import type { SplatModifierStack } from "./SplatModifierStack.js";

export declare const splatFields: readonly string[];
export declare const fragmentFields: readonly string[];
export declare function checkUniformName(
  name: string,
  fields: readonly string[],
): void;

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
  /** @param fields Names its modifiers' shader code already uses. */
  constructor(fields?: readonly string[]);
  readonly values: Record<string, SplatParameterValue>;
  readonly stacks: Set<SplatModifierStack>;
  readonly source: SplatParameters | null;
  inherit(source: SplatParameters): void;
  get(name: string): SplatParameterValue | undefined;
  delete(name: string): boolean;
  private invalidate;
  set(name: string, value: SplatParameterValue): boolean;
}
