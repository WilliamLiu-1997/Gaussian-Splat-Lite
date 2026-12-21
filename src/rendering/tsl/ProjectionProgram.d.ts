import type { Node } from "three/webgpu";
import type { Uniforms } from "../uniforms.js";
export type ProjectionView = {
  projectionMatrix: Node<"mat4">;
  renderToViewQuat: Node<"vec4">;
  renderToViewPos: Node<"vec3">;
  renderToViewScale: Node<"float">;
  near: Node<"float">;
  far: Node<"float">;
  renderSize: Node<"vec2">;
  blurVariance: Node<"vec2">;
};
export type ProjectionInput = {
  center: Node<"vec3">;
  lnScales: Node<"vec3">;
  quaternion: Node<"vec4">;
  rgb: Node<"vec3">;
  alphaShape: Node<"vec2">;
};
export type ProjectedCenter = {
  viewCenter: Node<"vec3">;
  clipCenter: Node<"vec4">;
  visible: Node<"bool">;
};
type ProjectionShape = {
  alpha: Node<"float">;
  quaternion: Node<"vec4">;
  scales: Node<"vec3">;
  maximumSupportRadius: Node<"float">;
  kernelPower: Node<"float">;
};
export type SplatProjection = {
  valid: Node<"bool">;
  clipCenter: Node<"vec4">;
  viewDepth: Node<"float">;
  /** NDC offsets for each +/-1 quad corner. */
  axis1: Node<"vec2">;
  axis2: Node<"vec2">;
  /** Source color space; the draw stage applies encodeLinear. */
  rgba: Node<"vec4">;
  supportRadius: Node<"float">;
  kernelPower: Node<"float">;
};
export type ProjectedShape = Pick<
  SplatProjection,
  "axis1" | "axis2" | "viewDepth" | "supportRadius"
> & {
  alpha: Node<"float">;
};
/**
 * How much further a wide kernel's support reaches per unit of kernel shape
 * above one; kernel shapes span one to five.
 */
export declare const WIDE_SUPPORT_GROWTH = 0.7;
/**
 * The fade a wide kernel subtracts so that, rescaled about its peak, it
 * reaches minAlpha at the given squared radius.
 */
export declare const wideEdgeFade: (
  alpha: Node<"float">,
  power: Node<"float">,
  radiusSquared: Node<"float">,
  minimumAlpha: Node<"float">,
) => Node<"float">;
/** Shared projection for vertex and compute paths. Call inside a TSL Fn. */
export declare function createProjectionProgram(
  uniforms: Uniforms,
  options?: {
    intersects?: (
      clipCenter: Node<"vec4">,
      scales: Node<"vec3">,
      supportRadius: Node<"float">,
    ) => Node<"bool">;
  },
): {
  project: (view: ProjectionView, source: ProjectionInput) => SplatProjection;
  projectCenter: (
    view: ProjectionView,
    center: Node<"vec3">,
    enabled?: Node<"bool">,
  ) => ProjectedCenter;
  projectShape: (
    view: ProjectionView,
    center: ProjectedCenter,
    shape: ProjectionShape,
    emit: (result: ProjectedShape) => void,
  ) => void;
  prepareShape: (
    source: Pick<ProjectionInput, "lnScales" | "quaternion">,
    alpha: Node<"float">,
    shapeAmount: Node<"float">,
  ) => ProjectionShape;
  visibleAlpha: (alpha: Node<"float">) => Node<"bool">;
  maxStdDev: Node<"float">;
  minAlpha: Node<"float">;
  clipXY: Node<"float">;
  focalAdjustment: Node<"float">;
};

export {};
