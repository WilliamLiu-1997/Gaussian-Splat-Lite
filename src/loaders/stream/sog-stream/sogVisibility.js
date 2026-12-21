import * as THREE from "three";
import { streamViews } from "../StreamCameras.js";

function projectionScale(camera) {
  const p = camera.projectionMatrix.elements;
  return p[11] === 0
    ? 1
    : Math.max(Math.abs(p[0]), Math.abs(p[5])) * Math.tan(Math.PI / 8);
}

/**
 * Capture the cameras that see the group without traversing the manifest or
 * reducing matrix precision.
 */
export function captureSogView(cameras, group) {
  const views = streamViews(cameras, group, projectionScale);
  let shown = cameras.length > 0;
  for (let node = group; node; node = node.parent) shown &&= node.visible;
  return { cameras: views, shown };
}
/** One input's tree bounds. */
export class SogVisibility {
  constructor(manifest) {
    this.manifest = manifest;
    this.cameras = [];
    this.bound = new THREE.Box3();
    this.closest = new THREE.Vector3();
    this.inverseModelView = new THREE.Matrix4();
    this.sourceTransform = new THREE.Matrix4();
  }
  prepareCameras(view, transform) {
    this.sourceTransform.fromArray(transform);
    const cameras = this.cameras;
    cameras.length = Math.min(cameras.length, view.cameras.length);
    view.cameras.forEach((camera, index) => {
      let state = cameras[index];
      if (!state) {
        state = {
          modelView: new THREE.Matrix4(),
          cameraPosition: new THREE.Vector3(),
          fovScale: 1,
        };
        cameras[index] = state;
      }
      state.modelView
        .fromArray(camera.modelView)
        .multiply(this.sourceTransform);
      this.inverseModelView.copy(state.modelView).invert();
      state.cameraPosition.setFromMatrixPosition(this.inverseModelView);
      state.fovScale = 1 / camera.scale;
    });
    return cameras;
  }
  measure(id, cameras, lodBehindPenalty) {
    const { nodeBounds } = this.manifest;
    const offset = id * 6;
    this.bound.min.fromArray(nodeBounds, offset);
    this.bound.max.fromArray(nodeBounds, offset + 3);
    // Keep surrounding regions in the budget. Any camera can request finer
    // detail; only the part of the direction behind that camera is penalized.
    let distance = Number.POSITIVE_INFINITY;
    for (const { modelView, cameraPosition, fovScale } of cameras) {
      this.bound
        .clampPoint(cameraPosition, this.closest)
        .applyMatrix4(modelView);
      // View-space +Z is behind the camera. This equals a smooth angular
      // distance multiplier, without dividing by zero inside the box.
      const penalizedDistance =
        this.closest.length() +
        Math.max(0, this.closest.z) * (lodBehindPenalty - 1);
      distance = Math.min(
        distance,
        Math.max(penalizedDistance * fovScale, 1e-6),
      );
    }
    return distance;
  }
}
