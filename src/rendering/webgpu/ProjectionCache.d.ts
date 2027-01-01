import type { Node } from "three/webgpu";
import type { PackedProjection } from "../tsl/ProjectionCodec.js";
import type { ProjectedVertexData } from "../tsl/SplatMaterial.js";
import { SplatStorage } from "./SplatStorage.js";
/** Screen-space records, 24 bytes per slot and eye. */
export declare class ProjectionCache extends SplatStorage {
  write(
    coord: Node<"ivec3">,
    projection: PackedProjection,
    rgb: Node<"uvec2">,
  ): void;
  read(
    coord: Node<"ivec3">,
    pixelScale: Node<"vec2">,
    centerRange: Node<"float">,
    /** NDC translation from the cached projection to the drawn one. */
    jitter: Node<"vec2">,
    /** Projection of the drawn eye. */
    projectionMatrix: Node<"mat4">,
    maxStdDev: Node<"float">,
    additiveMask?: Node<"uint">,
  ): Omit<ProjectedVertexData, "viewportOrigin">;
}
