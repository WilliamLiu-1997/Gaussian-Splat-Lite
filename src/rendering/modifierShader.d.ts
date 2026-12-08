import type { UniformNode } from "three/webgpu";
import type { SplatModifier } from "./SplatModifier.js";
import type { UniformType } from "./tsl/shaderUtils.js";
import type { Uniforms } from "./uniforms.js";

type ModifierParameters = ReturnType<SplatModifier["parameters"]>;

export declare const wgslTypes: Readonly<Record<UniformType, string>>;
export declare function shaderSignature(
  language: "glsl" | "wgsl",
  name: string,
  result: UniformType,
  fields: readonly (readonly [string, UniformType])[],
  parameters: ModifierParameters,
): string;
export declare function glslUniformArgs(
  parameters: ModifierParameters,
  uniforms: Uniforms,
  prefix: string,
  declarations: string[],
): string[];
export declare function nodeUniforms(
  parameters: ModifierParameters,
): Record<string, UniformNode<UniformType, unknown>>;
export {};
