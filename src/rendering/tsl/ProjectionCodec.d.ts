import type { Node } from "three/webgpu";
import type { ProjectedShape } from "./ProjectionProgram.js";
import type { ProjectedVertexData } from "./SplatMaterial.js";

export declare const encodeProjectedRgb: (rgb: Node<"vec3">) => Node<"uvec2">;
export type PackedProjection = {
  geometry: Node<"uvec4">;
  kernel: Node<"uint">;
};
type ProjectionRecord = ProjectedShape & {
  ndc: Node<"vec2">;
  kernelPower: Node<"float">;
};

/**
 * Pack the per-eye fields of the 24-byte record before adding shared RGB.
 */
export declare function packProjection(
  projection: ProjectionRecord,
  pixelScale: Node<"vec2">,
  centerRange: Node<"float">,
  minAlpha: Node<"float">,
  maxStdDev: Node<"float">,
): PackedProjection;
/** Decode a projected record and expand the current geometry corner. */
export declare function unpackProjection(
  first: Node<"uvec4">,
  second: Node<"uvec4">,
  pixelScale: Node<"vec2">,
  centerRange: Node<"float">,
  jitter: Node<"vec2">,
  matrix: Node<"mat4">,
  maxStdDev: Node<"float">,
  additiveMask?: Node<"uint">,
): Omit<ProjectedVertexData, "viewportOrigin">;

export {};
