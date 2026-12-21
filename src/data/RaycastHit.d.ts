import type { Vector3 } from "three";
import type { SplatIntersection, SplatMesh } from "../scene/SplatMesh.js";
export declare class RaycastHit {
  readonly object: SplatMesh;
  readonly distance: number;
  readonly point: Vector3;
  constructor(
    object: SplatMesh,
    distance: number,
    point: Vector3,
    drawIndex: number,
  );
  get splat(): SplatIntersection["splat"];
}
