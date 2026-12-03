import type { Node } from "three/webgpu";
import type { SplatModifierStack } from "../SplatModifierStack.js";
import type { Uniforms } from "../uniforms.js";
export declare function createGenerateProgram({
  uniforms,
  modifier,
  language,
}: {
  uniforms: Uniforms;
  modifier?: SplatModifierStack | null;
  language?: "glsl" | "wgsl";
}): (index: Node<"uint">) => {
  accumulatorA: Node<"uvec4">;
  accumulatorB: Node<"uvec4">;
  stochasticSeed: Node<"uint">;
};
