import type { Node } from "three/webgpu";
export declare function packRgbCodes(
  codes: Node<"uvec3">,
  range: Node<"uint">,
): Node<"uvec2">;
export declare function unpackRgbCodes(
  low: Node<"uint">,
  high: Node<"uint">,
): Node<"uvec3">;
/**
 * Camera-relative 24-byte WebGL accumulator record. Only `xy` of `second` is stored.
 */
export declare function packAccumulator(generated: {
  center: Node<"vec3">;
  lnScales: Node<"vec3">;
  quaternion: Node<"vec4">;
  rgba: Node<"vec4">;
  shapeAmount: Node<"float">;
}): { first: Node<"uvec4">; second: Node<"uvec4"> };
export declare const decodeAccumulatorCenter: (
  first: Node<"uvec4">,
) => Node<"vec3">;
/** Alpha and shape amount. */
export declare const decodeAccumulatorAlphaShape: (
  first: Node<"uvec4">,
) => Node<"vec2">;
export declare const decodeAccumulatorLnScales: (
  first: Node<"uvec4">,
) => Node<"vec3">;
export declare const decodeAccumulatorRgb: (
  first: Node<"uvec4">,
  second: Node<"uvec4">,
) => Node<"vec3">;
export declare function decodeAccumulatorQuaternion(
  second: Node<"uvec4">,
): Node<"vec4">;
