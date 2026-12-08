import type { Node } from "three/webgpu";
import type { SplatMaterialOptions } from "./backend.js";
import type { Uniforms } from "./uniforms.js";

export declare function glslFragmentModifier(
  shader: string,
  modifiers: SplatMaterialOptions["fragmentModifiers"],
  values: SplatMaterialOptions["fragmentParameters"],
  uniforms: Uniforms,
): string;
export declare function nodeFragmentModifier(
  modifiers: SplatMaterialOptions["fragmentModifiers"],
  values: SplatMaterialOptions["fragmentParameters"],
  language: "glsl" | "wgsl",
):
  | ((color: Node<"vec4">, uv: Node<"vec2">, peakAlpha: Node<"float">) => void)
  | null;
