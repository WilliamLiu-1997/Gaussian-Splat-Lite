import type * as THREE from "three";
import type { Node, NodeMaterial } from "three/webgpu";
import type { Uniforms } from "../uniforms.js";
export type ProjectedVertexData = {
  clipPosition: Node<"vec4">;
  /** Half RGB/kernel power and float32 alpha/squared support radius. The alpha sign flags additive blending. */
  packedSplat: Node<"uvec4">;
  splatUv: Node<"vec2">;
  /** Low 15 bits of the source hash, for stochastic draws only. */
  stochasticSeed?: Node<"uint">;
  viewportOrigin: Node<"vec2">;
};
export type SplatNodeMaterial = NodeMaterial & { uniforms: Uniforms };
/**
 * Sorted and stochastic variants compile separate graphs, so sorted drawing
 * carries no coverage varyings, seed loads or mode branches.
 */
export declare function createSplatNodeMaterial({
  uniforms,
  vertexData,
  premultipliedAlpha,
  transparent,
  depthTest,
  depthWrite,
  stochastic,
}: {
  uniforms: Uniforms;
  /** Replaces accumulator projection, e.g. with a GPU projection cache. */
  vertexData?: (
    camera: THREE.Camera,
    stochastic: boolean,
  ) => ProjectedVertexData;
  premultipliedAlpha: boolean;
  transparent: boolean;
  depthTest: boolean;
  depthWrite: boolean;
  stochastic: boolean;
}): SplatNodeMaterial;
