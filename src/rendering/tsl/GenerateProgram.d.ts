import type { Node } from "three/webgpu";
import type { SplatModifierProgram } from "../SplatModifierPrograms.js";
import type { Uniforms } from "../uniforms.js";
export declare function createGenerateProgram({
  uniforms,
  modifierProgram,
  language,
}: {
  uniforms: Uniforms;
  modifierProgram?: SplatModifierProgram | null;
  language?: "glsl" | "wgsl";
}): (
  index: Node<"uint">,
  emit: (splat: {
    finishColor?: () => Node<"vec3">;
    center: Node<"vec3">;
    lnScales: Node<"vec3">;
    quaternion: Node<"vec4">;
    rgba: Node<"vec4">;
    shapeAmount: Node<"float">;
    stochasticSeed: Node<"uint">;
  }) => void,
  onCenter?: (center: Node<"vec3">, stochasticSeed: Node<"uint">) => void,
) => void;
