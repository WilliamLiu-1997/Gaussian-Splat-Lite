import { MathUtils, Vector3 } from "three";
import { createOrbitControls } from "../shared/orbitControls.js";

const { clamp, radToDeg, smoothstep } = MathUtils;
const maxRadius = 15;

// Keep the pivot and gestures on the viewport across renderer changes.
export function createMapleOrbit(camera, viewport) {
  const center = new Vector3();
  const controls = createOrbitControls(viewport, start(), {
    near: 4.1,
    far: maxRadius,
    minPitch: -0.4,
    maxPitch: 0.63,
  });
  const { current } = controls;

  function start() {
    const portrait = camera.aspect < 0.86;
    center.set(portrait ? 0.37 : 0.15, portrait ? 2.97 : 2.98, 0);
    return {
      yaw: portrait ? -0.035 : -0.043,
      pitch: portrait ? -0.11 : -0.13,
      radius: portrait ? 11.2 : 13.18,
    };
  }

  function resolvePitch(goal) {
    const { radius } = current;
    // Keep the eye above the meadow and its outer edge out of view.
    const clearance = 0.55 + Math.max(0, radius + center.x - 13) * 0.095;
    const low = Math.asin((clearance - center.y) / radius);
    const high = 0.63 - 0.425 * smoothstep(radius, 6, maxRadius);
    current.pitch = clamp(current.pitch, low, high);
    goal.pitch = clamp(goal.pitch, low, high);
    return goal.pitch;
  }

  function update(dt) {
    controls.update(dt, resolvePitch);
    const { yaw, pitch, radius } = current;
    camera.position
      .setFromSphericalCoords(radius, Math.PI / 2 - pitch, yaw)
      .add(center);
    camera.lookAt(center);

    const angle = (width) => radToDeg(2 * Math.atan(width / camera.aspect));
    const base = camera.aspect < 0.86 ? 55 : Math.max(38.6, angle(0.495));
    const wide = clamp(angle(0.401), 42, 86);
    const fov =
      base + Math.max(0, wide - base) * smoothstep(radius, 13.2, maxRadius);
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }

  return {
    reset: () => controls.reset(start()),
    update,
    resize() {
      if (!controls.changed) controls.reset(start(), true);
      update(0);
    },
    get radius() {
      return current.radius;
    },
    dispose: controls.dispose,
  };
}
