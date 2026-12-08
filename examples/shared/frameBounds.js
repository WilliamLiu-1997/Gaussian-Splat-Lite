import { MathUtils, Vector3 } from "three";

const size = new Vector3();

export function flySpeedForRadius(radius) {
  return Math.min(1, radius / 25);
}

function boundsRadius(bounds) {
  return Math.max(bounds.getSize(size).length() * 0.5, 0.01);
}

export function flySpeedForBounds(bounds) {
  return flySpeedForRadius(boundsRadius(bounds));
}

export function frameBounds(
  bounds,
  camera,
  controls,
  position,
  target = bounds.getCenter(new Vector3()),
) {
  const radius = boundsRadius(bounds);

  camera.near = Math.min(radius * 0.001, 0.1);
  camera.far = radius * 200;
  camera.updateProjectionMatrix();
  if (position) {
    camera.position.copy(position);
  } else {
    const elevation = MathUtils.degToRad(20);
    camera.position
      .set(0, Math.sin(elevation), Math.cos(elevation))
      .multiplyScalar(Math.min(10, radius))
      .add(target);
  }
  camera.lookAt(target);
  camera.updateMatrixWorld(true);

  controls.minDistance = Math.min(1, radius * 0.01);
  controls.flySpeedMultiplier = flySpeedForRadius(radius);
  controls.setCamera(camera);
}
