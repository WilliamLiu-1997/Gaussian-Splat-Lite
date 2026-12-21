import { MathUtils } from "three";
import { createOrbitControls } from "../shared/orbitControls.js";

const { clamp } = MathUtils;
const { sin, cos } = Math;
const steepest = 0.62;

/**
 * A camera that circles the pivot: drag to turn and tilt it, scroll or pinch
 * to move in and out. It rises over a dune rather than pass through it.
 */
export function createView(camera, viewport, preset, at) {
  const { pivot, near, far } = preset;
  const start = { yaw: 0, pitch: preset.pitch, radius: preset.distance };
  const controls = createOrbitControls(viewport, start, {
    near,
    far,
    minPitch: -0.1,
    maxPitch: steepest,
    reserveTouch: true,
  });
  const { current } = controls;
  let portrait = 0;

  function place(tilt, visit) {
    const { yaw, radius } = current;
    // Keep the cloud opening and its reflection in a narrow frame.
    const bearing = yaw - 0.21 * portrait;
    const elevation = tilt + 0.036 * portrait;
    const flat = radius * cos(elevation);
    return visit(
      pivot.x + flat * sin(bearing),
      pivot.y + radius * sin(elevation),
      pivot.z + flat * cos(bearing),
    );
  }

  // Whether the eye and the first metres of its line of sight clear the
  // ground at this tilt.
  const clear = (tilt) =>
    place(tilt, (x, y, z) => {
      for (const [t, room] of [
        [0, 3.4],
        [0.15, 2.4],
        [0.3, 1.6],
        [0.45, 0.9],
      ])
        if (
          y + (pivot.y - y) * t <
          at(x + (pivot.x - x) * t, z + (pivot.z - z) * t) + room
        )
          return false;
      return true;
    });

  function resolvePitch(goal) {
    let low = goal.pitch,
      high = steepest;
    if (clear(low)) return low;
    for (let k = 0; k < 12; k++) {
      const mid = (low + high) / 2;
      if (clear(mid)) high = mid;
      else low = mid;
    }
    return high;
  }

  function update(dt) {
    portrait = clamp((1 - camera.aspect) / 0.55, 0, 1);
    controls.update(dt, resolvePitch);
    place(current.pitch, (x, y, z) => camera.position.set(x, y, z));
    camera.lookAt(pivot.x, pivot.y, pivot.z);
    const fov = MathUtils.lerp(preset.fov, 62, portrait);
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
  }

  return {
    update,
    reset: () => controls.reset(start),
    get looking() {
      return controls.looking;
    },
    dispose: controls.dispose,
  };
}
