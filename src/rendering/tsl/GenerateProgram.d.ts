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
}): ((index: Node<"uint">) => {
  accumulatorA: Node<"uvec4">;
  accumulatorB: Node<"uvec4">;
  stochasticSeed: Node<"uint">;
}) & {
  /** `isVisible` returns true to keep a camera-relative center for decoding. */
  prepare: (
    index: Node<"uint">,
    isVisible?: (center: Node<"vec3">) => Node<"bool">,
    eagerColor?: boolean,
  ) => {
    resolveRgb: () => Node<"vec3">;
    valid: Node<"bool">;
    center: Node<"vec3">;
    lnScales: Node<"vec3">;
    quaternion: Node<"vec4">;
    rgba: Node<"vec4">;
    shapeAmount: Node<"float">;
    stochasticSeed: Node<"uint">;
  };
};
