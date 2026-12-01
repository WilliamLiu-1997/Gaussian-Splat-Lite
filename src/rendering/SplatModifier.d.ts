import type { Vector3 } from "three";
import type { Node } from "three/webgpu";
import type { SplatModifierStack } from "./SplatModifierStack.js";
import type { Uniforms } from "./uniforms.js";

export type SplatModifierUniforms = Record<
  string,
  | { type: "worldPosition"; value: Vector3 }
  | {
      type:
        | "float"
        | "int"
        | "uint"
        | "bool"
        | "vec2"
        | "vec3"
        | "vec4"
        | "mat3"
        | "mat4";
      value: unknown;
    }
>;
export interface SplatModifierOptions<
  U extends SplatModifierUniforms = SplatModifierUniforms,
> {
  uniforms?: U;
  /** Enable per-Splat seeds in a renderer modifier. Defaults to false. */
  useSeed?: boolean;
  glsl?: string;
  wgsl?: string;
  tsl?: (
    splat: {
      center: Node<"vec3">;
      renderOrigin: Node<"vec3">;
      scale: Node<"vec3">;
      rotation: Node<"vec4">;
      color: Node<"vec4">;
      seed: Node<"uint">;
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
/** Add it to a SplatMesh or a GaussianSplatRenderer. Holders share its uniforms. */
export declare class SplatModifier<
  U extends SplatModifierUniforms = SplatModifierUniforms,
> {
  constructor(options: SplatModifierOptions<U>);
  readonly isSplatModifier: true;
  readonly version: number;
  readonly useSeed: boolean;
  /** @internal */ parameters(
    origin: Vector3,
  ): Record<string, { type: string; readonly value: unknown }>;
  setUniform(name: string, value: unknown): void;
  /** Request a refresh after changing an external shader input. */
  invalidate(): void;
}
export type ModifierBinding = {
  groups: readonly {
    stack: SplatModifierStack;
    indexed?: boolean;
    range?: { value: Vector3 };
  }[];
  useSeed: boolean;
};
export declare function glslModifier(
  shader: string,
  binding: ModifierBinding | null,
  uniforms: Uniforms,
): string;
export declare function nodeModifier(
  binding: SplatModifierStack | ModifierBinding | null,
  stage: string,
  language: "glsl" | "wgsl",
  uniforms: Uniforms,
):
  | ((
      record: {
        center: Node<"vec3">;
        lnScales: Node<"vec3">;
        quaternion: Node<"vec4">;
        rgba: Node<"vec4">;
      },
      seed: Node<"uint">,
      splatIndex?: Node<"uint">,
    ) => void)
  | null;
