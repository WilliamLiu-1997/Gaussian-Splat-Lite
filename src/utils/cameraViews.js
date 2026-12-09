import * as THREE from "three";

const identity = new THREE.Matrix4();
const viewVectorTmp = new THREE.Vector3();

export function isStandaloneCamera(camera) {
  return !camera.isArrayCamera && camera.viewport === undefined;
}

/**
 * The eyes of a WebXR camera, or the camera itself. An ArrayCamera without
 * eyes draws as a single view.
 */
export function getViews(camera) {
  return camera.isArrayCamera && camera.cameras.length > 0
    ? camera.cameras
    : [camera];
}

/** Views ready to contribute to the shared pose. Draw slots still follow Three's eye order. */
export function getPoseViews(camera) {
  const eyes = camera.isArrayCamera ? camera.cameras : [camera];
  if (isStandaloneCamera(camera)) return eyes;
  return eyes.filter(
    (eye) =>
      (eye.viewport?.z ?? 0) > 0 &&
      (eye.viewport?.w ?? 0) > 0 &&
      !eye.projectionMatrix.equals(identity),
  );
}

/**
 * Stores the views' mean position and forward direction: the camera's pose,
 * or for WebXR eyes the shared head. Reads world matrices as Three composed
 * them with any camera rig.
 */
export function getMeanViewPose(views, position, direction) {
  position.set(0, 0, 0);
  direction.set(0, 0, 0);
  for (const view of views) {
    position.add(viewVectorTmp.setFromMatrixPosition(view.matrixWorld));
    direction.add(
      viewVectorTmp.setFromMatrixColumn(view.matrixWorld, 2).normalize(),
    );
  }
  position.divideScalar(views.length);
  direction.normalize().negate();
}

const meanPosition = new THREE.Vector3();
const meanDirection = new THREE.Vector3();
const forward = new THREE.Vector3(0, 0, -1);
const rotation = new THREE.Quaternion();

/**
 * Stores the world matrix of the views' mean pose and returns it: a single
 * view's own matrix, or for WebXR eyes the shared head.
 */
export function getMeanViewMatrix(views, matrix) {
  const first = views[0].matrixWorld;
  if (views.length === 1) return matrix.copy(first);
  getMeanViewPose(views, meanPosition, meanDirection);
  // Rotate in the first view's space so the rig's full world scale is preserved.
  meanDirection.transformDirection(matrix.copy(first).invert());
  rotation.setFromUnitVectors(forward, meanDirection);
  return matrix
    .makeRotationFromQuaternion(rotation)
    .premultiply(first)
    .setPosition(meanPosition);
}
