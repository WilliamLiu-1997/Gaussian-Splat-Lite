import type { Node } from "three/webgpu";
export declare const MODIFIERS_OFF = 0x200000;
/**
 * Camera-relative 24-byte record shared by the WebGL accumulator and the
 * WebGPU work buffer. Only `xy` of `second` is stored.
 */
export declare function packAccumulator(
  generated: {
    center: Node<"vec3">;
    lnScales: Node<"vec3">;
    quaternion: Node<"vec4">;
    rgba: Node<"vec4">;
    shapeAmount: Node<"float">;
  },
  renderModifiersEnabled: Node<"bool">,
): { first: Node<"uvec4">; second: Node<"uvec4"> };
/**
 * Three 11-bit RGB codes and their 3-bit range in bits 0–35, low word first.
 */
export declare const encodeRgb: (rgb: Node<"vec3">) => Node<"uvec2">;
export declare const decodeAccumulatorCenter: (
  first: Node<"uvec4">,
) => Node<"vec3">;
/** Alpha and shape amount. */
export declare const decodeAccumulatorAlphaShape: (
  first: Node<"uvec4">,
) => Node<"vec2">;
export declare const decodeAccumulatorLnScales: (
  first: Node<"uvec4">,
  second: Node<"uvec4">,
) => Node<"vec3">;
export declare const decodeAccumulatorRgb: (
  second: Node<"uvec4">,
) => Node<"vec3">;
export declare function decodeAccumulatorQuaternion(
  first: Node<"uvec4">,
): Node<"vec4">;
export declare function accumulatorModifiersEnabled(
  first: Node<"uvec4">,
): Node<"bool">;
