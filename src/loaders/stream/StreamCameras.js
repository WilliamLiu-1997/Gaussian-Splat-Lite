import * as THREE from "three";
const size = new THREE.Vector2();
const identity = new THREE.Matrix4();

/** Capture ready XR eyes independently; mono emulation gives one eye a zero-width viewport. */
export function streamViews(cameras) {
  const views = [];
  for (const camera of cameras) {
    if (camera.isArrayCamera) {
      for (const eye of camera.cameras) {
        if (
          (eye.viewport?.z ?? 0) > 0 &&
          (eye.viewport?.w ?? 0) > 0 &&
          !eye.projectionMatrix.equals(identity) &&
          !(eye.matrixWorld.equals(identity) && !eye.matrix.equals(identity))
        )
          views.push(eye);
      }
    } else {
      camera.updateWorldMatrix(true, false);
      views.push(camera);
    }
  }
  return views;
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
