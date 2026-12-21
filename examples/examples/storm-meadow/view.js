import { MathUtils } from "three";

const { clamp, damp, euclideanModulo } = MathUtils;
const { sin, cos, hypot, PI } = Math;
const steepest = 0.62;

/**
 * A camera that circles the pivot: drag to turn and tilt it, scroll or pinch
 * to move in and out. It rises over a dune rather than pass through it.
 */
export function createView(camera, viewport, preset, at) {
  const events = new AbortController(),
    { signal } = events;
  const { pivot } = preset;
  const pointers = new Map();
  const start = { yaw: 0, pitch: preset.pitch, radius: preset.distance },
    goal = { ...start };
  let { yaw, pitch, radius } = start;
  let dragged = 0,
    portrait = 0;

  function place(tilt, visit) {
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

  function update(dt) {
    portrait = clamp((1 - camera.aspect) / 0.55, 0, 1);
    yaw = damp(yaw, goal.yaw, 12, dt);
    radius = damp(radius, goal.radius, 12, dt);
    let low = goal.pitch,
      high = steepest;
    if (!clear(low))
      for (let k = 0; k < 12; k++) {
        const mid = (low + high) / 2;
        if (clear(mid)) high = mid;
        else low = mid;
      }
    else high = low;
    pitch = damp(pitch, high, 12, dt);

    place(pitch, (x, y, z) => camera.position.set(x, y, z));
    camera.lookAt(pivot.x, pivot.y, pivot.z);
    const fov = MathUtils.lerp(preset.fov, 62, portrait);
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
  }

  function zoom(factor) {
    goal.radius = clamp(goal.radius * factor, preset.near, preset.far);
  }

  function span() {
    const [a, b] = pointers.values();
    return hypot(a.clientX - b.clientX, a.clientY - b.clientY) + 1;
  }

  // One finger belongs to the hand in the grass. A mouse turns the camera
  // once it has dragged a few pixels, and two fingers always do.
  function turning() {
    const [first] = pointers.values();
    return (
      pointers.size === 2 ||
      (pointers.size === 1 && first.pointerType !== "touch" && dragged > 4)
    );
  }

  viewport.addEventListener(
    "pointerdown",
    (event) => {
      if (pointers.size === 2) return;
      pointers.set(event.pointerId, event);
      viewport.setPointerCapture(event.pointerId);
      dragged = 0;
    },
    { signal },
  );
  viewport.addEventListener(
    "pointermove",
    (event) => {
      const last = pointers.get(event.pointerId);
      if (!last) return;
      const before = pointers.size === 2 ? span() : 0;
      pointers.set(event.pointerId, event);
      const dx = event.clientX - last.clientX,
        dy = event.clientY - last.clientY;
      dragged += hypot(dx, dy);
      if (!turning()) return;
      if (before) zoom(before / span());
      goal.yaw -= (dx * 0.0055) / pointers.size;
      goal.pitch = clamp(
        goal.pitch + (dy * 0.0026) / pointers.size,
        -0.1,
        steepest,
      );
    },
    { signal },
  );
  viewport.addEventListener(
    "lostpointercapture",
    (event) => pointers.delete(event.pointerId),
    { signal },
  );
  viewport.addEventListener("contextmenu", (e) => e.preventDefault(), {
    signal,
  });
  viewport.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      zoom(Math.exp(event.deltaY * 0.0013));
    },
    { passive: false, signal },
  );

  return {
    update,
    reset() {
      // Turn back the short way round.
      yaw = euclideanModulo(yaw + PI, 2 * PI) - PI;
      Object.assign(goal, start);
    },
    // True while a gesture is turning the camera.
    get looking() {
      return turning();
    },
    dispose: () => events.abort(),
  };
}
