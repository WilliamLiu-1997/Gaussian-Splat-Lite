// Head sway should not start a new LOD selection. Rendering uses the live eye every frame.
const minLodTurnDot = Math.cos(Math.PI / 180);
export function syncLodCamera(lod, eye, metre) {
  if (
    lod.position.distanceToSquared(eye.position) > (0.08 * metre) ** 2 ||
    Math.abs(lod.quaternion.dot(eye.quaternion)) < minLodTurnDot
  ) {
    lod.position.copy(eye.position);
    lod.quaternion.copy(eye.quaternion);
  }
  lod.projectionMatrix.copy(eye.projectionMatrix);
}
