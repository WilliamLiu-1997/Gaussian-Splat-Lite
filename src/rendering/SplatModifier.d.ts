import type { Color, Matrix3, Matrix4, Vector2, Vector3, Vector4 } from "three";
import type { Node } from "three/webgpu";
import type { SplatModifierProgram } from "./SplatModifierPrograms.js";
import type { SplatParameterValue } from "./SplatParameters.js";
import type { Uniforms } from "./uniforms.js";

export type SplatModifierUniforms = Record<
  string,
  | { type: "float" | "int" | "uint"; value: number }
  | { type: "bool"; value: boolean }
  | { type: "vec2"; value: Vector2 }
  | { type: "vec3"; value: Vector3 | Color }
  | { type: "worldPosition"; value: Vector3 }
  | { type: "vec4"; value: Vector4 }
  | { type: "mat3"; value: Matrix3 }
  | { type: "mat4"; value: Matrix4 }
>;
export interface SplatModifierOptions<
  U extends SplatModifierUniforms = SplatModifierUniforms,
> {
  uniforms?: U;
  glsl?: string;
  wgsl?: string;
  tsl?: (
    splat: {
      center: Node<"vec3">;
      renderOrigin: Node<"vec3">;
      scale: Node<"vec3">;
      rotation: Node<"vec4">;
      color: Node<"vec4">;
      /** Kernel shape from 0 (Gaussian) to 1 (widest). */
      shapeAmount: Node<"float">;
      seed: Node<"uint">;
      /** Matches the storageIndex supplied by forEachSplat() for this Splat. */
      storageIndex: Node<"uint">;
    },
    uniforms: {
      [K in keyof U]: Node<
        U[K]["type"] extends "worldPosition"
          ? "vec3"
          : Exclude<U[K]["type"], "worldPosition">
      >;
    },
  ) => void;
}
/** Reusable shader code and uniform defaults for meshes and streaming sources. */
export declare class SplatModifier<
  U extends SplatModifierUniforms = SplatModifierUniforms,
> {
  constructor(options: SplatModifierOptions<U>);
  readonly isSplatModifier: true;
  readonly version: number;
  /** @internal */ parameters(
    values: { value: Record<string, SplatParameterValue> | null },
    origin: Vector3,
  ): Record<string, { type: string; readonly value: unknown }>;
  /** Request a refresh after changing an external shader input. */
  invalidate(): void;
}
export type SplatFragmentModifierUniforms = Record<
  string,
  Exclude<SplatModifierUniforms[string], { type: "worldPosition" }>
>;
export interface SplatFragmentModifierOptions<
  U extends SplatFragmentModifierUniforms = SplatFragmentModifierUniforms,
> {
  uniforms?: U;
  glsl?: string;
  wgsl?: string;
  tsl?: (
    fragment: {
      /** RGB and this pixel's opacity. */
      color: Node<"vec4">;
      /** Projected center opacity before kernel falloff and edge fade. */
      readonly peakAlpha: Node<"float">;
      /** Position inside the Splat, in standard deviations from its center. */
      readonly uv: Node<"vec2">;
    },
    uniforms: { [K in keyof U]: Node<U[K]["type"]> },
  ) => void;
}
/** Shader code and uniform defaults that run for each pixel of every Splat a renderer draws. */
export declare class SplatFragmentModifier<
  U extends SplatFragmentModifierUniforms = SplatFragmentModifierUniforms,
> {
  constructor(options: SplatFragmentModifierOptions<U>);
  readonly isSplatFragmentModifier: true;
  readonly version: number;
  /** @internal */ parameters(values: {
    value: Record<string, SplatParameterValue> | null;
  }): Record<string, { type: string; readonly value: unknown }>;
  /** Request a redraw after changing an external shader input. */
  invalidate(): void;
}
export declare function glslModifiers(
  shader: string,
  program: SplatModifierProgram | null,
  uniforms: Uniforms,
): string;
export declare function nodeModifiers(
  program: SplatModifierProgram | null,
  language: "glsl" | "wgsl",
  uniforms: Uniforms,
):
  | ((
      record: {
        center: Node<"vec3">;
        lnScales: Node<"vec3">;
        quaternion: Node<"vec4">;
        rgba: Node<"vec4">;
        shapeAmount: Node<"float">;
      },
      seed: Node<"uint">,
      storageIndex: Node<"uint">,
    ) => void)
  | null;
