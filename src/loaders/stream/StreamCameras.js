import * as THREE from "three";
import { getMeanViewMatrix, getPoseViews } from "../../utils/cameraViews.js";

const size = new THREE.Vector2();

/** Capture one LOD view per camera, with the mean pose and finest projection scale of its ready eyes. */
export function streamViews(cameras, group, projectionScale) {
  group.updateWorldMatrix(true, false);
  const views = [];
  for (const camera of cameras) {
    let eyes = [camera];
    if (camera.isArrayCamera) {
      eyes = getPoseViews(camera);
      if (!eyes.length) continue;
    } else camera.updateWorldMatrix(true, false);
    views.push({
      modelView: getMeanViewMatrix(eyes, new THREE.Matrix4())
        .invert()
        .multiply(group.matrixWorld).elements,
      scale: Math.max(...eyes.map((eye) => projectionScale(eye))),
    });
  }
  return views;
}

export function streamViewKey(views) {
  return views
    .map(({ modelView, scale }) => `${modelView.join(",")}/${scale}`)
    .join(";");
}

/** Cameras that select a streamed model's detail, with their resolutions. */
export class StreamCameras {
  constructor() {
    // Keys keep registration order.
    this.resolutions = new Map();
  }
  /** Registered cameras, in registration order. */
  get cameras() {
    return [...this.resolutions.keys()];
  }
  has(camera) {
    return this.resolutions.has(camera);
  }
  add(camera) {
    if (this.resolutions.has(camera)) return false;
    this.resolutions.set(camera, new THREE.Vector2());
    return true;
  }
  delete(camera) {
    return this.resolutions.delete(camera);
  }
  setResolution(camera, xOrVec, y) {
    const resolution = this.resolutions.get(camera);
    if (!resolution) return false;
    const width = typeof xOrVec === "number" ? xOrVec : xOrVec.x;
    const height = typeof xOrVec === "number" ? (y ?? Number.NaN) : xOrVec.y;
    if (!(width > 0 && height > 0) || !Number.isFinite(width + height))
      throw new Error("Camera resolution must be positive and finite");
    resolution.set(width, height);
    return true;
  }
  setResolutionFromRenderer(camera, renderer) {
    return this.setResolution(camera, renderer.getSize(size));
  }
  /** The camera's resolution, or undefined until one is set. */
  getResolution(camera) {
    const resolution = this.resolutions.get(camera);
    return resolution && resolution.x > 0 ? resolution : undefined;
  }
  /**
   * Registered cameras that see `layers`. Throws when none are registered,
   * since nothing could select detail.
   */
  seeing(layers) {
    if (!this.resolutions.size)
      throw new Error("Register a camera with setCamera() before update()");
    const cameras = [];
    for (const camera of this.resolutions.keys())
      if (camera.layers.test(layers)) cameras.push(camera);
    return cameras;
  }
}
