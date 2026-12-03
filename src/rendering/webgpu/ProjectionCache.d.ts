import type { Node } from "three/webgpu";
import type { SplatProjection } from "../tsl/ProjectionProgram.js";
import type { ProjectedVertexData } from "../tsl/SplatMaterial.js";
import { SplatStorage } from "./SplatStorage.js";
/** Screen-space records, 24 bytes per slot and eye. */
export declare class ProjectionCache extends SplatStorage {
  write(
    index: Node<"uint">,
    projection: SplatProjection,
    ndc: Node<"vec2">,
    pixelScale: Node<"vec2">,
    centerRange: Node<"float">,
    minAlpha: Node<"float">,
    maxStdDev: Node<"float">,
  ): void;
  /**
   * A shared WebXR slot another eye draws: a transparent record whose
   * corners collapse to one point, behind a perspective camera.
   */
  writeHidden(index: Node<"uint">): void;
  read(
    index: Node<"uint">,
    pixelScale: Node<"vec2">,
    centerRange: Node<"float">,
    /** NDC translation from the cached projection to the drawn one. */
    jitter: Node<"vec2">,
    /** Projection of the drawn eye. */
    projectionMatrix: Node<"mat4">,
    maxStdDev: Node<"float">,
  ): Omit<ProjectedVertexData, "viewportOrigin">;
}
