import { MathUtils, Vector3 } from "three";

const { clamp, damp, radToDeg, smoothstep } = MathUtils;
const maxRadius = 15;

// Keep the pivot and gestures on the viewport across renderer changes.
export function createMapleOrbit(camera, viewport) {
  const center = new Vector3();
  const pointers = new Map();
  const events = new AbortController();
  const { signal } = events;
  let yaw, pitch, radius, goal;
  let changed = false;

  function reset() {
    const portrait = camera.aspect < 0.86;
    center.set(portrait ? 0.37 : 0.15, portrait ? 2.97 : 2.98, 0);
    yaw = portrait ? -0.035 : -0.043;
    pitch = portrait ? -0.11 : -0.13;
    radius = goal = portrait ? 11.2 : 13.18;
    changed = false;
    update(0);
  }

  function update(dt) {
    radius = damp(radius, goal, 15, dt);
    if (Math.abs(goal - radius) < 0.001) radius = goal;
    // Keep the eye above the meadow and its outer edge out of view.
    const clearance = 0.55 + Math.max(0, radius + center.x - 13) * 0.095;
    const low = Math.asin((clearance - center.y) / radius);
    const high = 0.63 - 0.425 * smoothstep(radius, 6, maxRadius);
    pitch = clamp(pitch, Math.max(-0.4, low), high);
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

  function zoom(factor) {
    changed = true;
    goal = clamp(goal * factor, 4.1, maxRadius);
  }

  function span() {
    const [a, b] = pointers.values();
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) + 1;
  }

  function start(event) {
    if (event.button !== 0 || pointers.size === 2) return;
    viewport.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, event);
  }

  function move(event) {
    const prev = pointers.get(event.pointerId);
    if (!prev) return;
    if (pointers.size === 2) {
      const before = span();
      pointers.set(event.pointerId, event);
      zoom(before / span());
    } else {
      changed = true;
      yaw -= (event.clientX - prev.clientX) * 0.0055;
      pitch += (event.clientY - prev.clientY) * 0.0026;
      pointers.set(event.pointerId, event);
    }
  }

  function wheel(event) {
    event.preventDefault();
    zoom(Math.exp(event.deltaY * 0.0013));
  }

  viewport.addEventListener("pointerdown", start, { signal });
  viewport.addEventListener("pointermove", move, { signal });
  viewport.addEventListener(
    "lostpointercapture",
    (event) => pointers.delete(event.pointerId),
    { signal },
  );
  viewport.addEventListener("wheel", wheel, { passive: false, signal });

  return {
    reset,
    update,
    resize() {
      if (changed) update(0);
      else reset();
    },
    get radius() {
      return radius;
    },
    dispose: () => events.abort(),
  };
}
