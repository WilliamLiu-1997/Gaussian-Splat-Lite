import type { Node } from "three/webgpu";
import type { Uniforms } from "../uniforms.js";
import type { SplatProjection } from "./ProjectionProgram.js";

export declare function fragmentParameters(uniforms: Uniforms): Node<"vec4">;
export declare function stochasticValue(noise: Node<"uint">): Node<"float">;
export declare function splatCoverage(
  packed: Node<"uvec4">,
  uv: Node<"vec2">,
  params: Node<"vec4">,
  noise?: Node<"uint">,
  signedAlpha?: boolean,
): { alpha: Node<"float">; blue: Node<"float"> };
export declare function splatCorner(
  projected: SplatProjection,
  minAlpha: Node<"float">,
): { xy: Node<"vec2">; uv: Node<"vec2">; radiusSquared: Node<"float"> };
