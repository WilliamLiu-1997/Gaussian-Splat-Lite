import { MathUtils } from "three";

const { clamp, damp, euclideanModulo } = MathUtils;
const { hypot, PI } = Math;

export function createOrbitControls(
  viewport,
  start,
  { near, far, minPitch, maxPitch, reserveTouch = false },
) {
  const events = new AbortController();
  const { signal } = events;
  const pointers = new Map();
  const current = { ...start };
  const goal = { ...start };
  let dragged = 0;
  let changed = false;

  function reset(view, immediate = false) {
    changed = false;
    Object.assign(goal, view);
    if (immediate) Object.assign(current, view);
    else {
      // Return along the shorter arc.
      const delta = euclideanModulo(current.yaw - view.yaw + PI, 2 * PI) - PI;
      current.yaw = view.yaw + delta;
    }
  }

  function update(dt, resolvePitch) {
    current.yaw = damp(current.yaw, goal.yaw, 12, dt);
    current.radius = damp(current.radius, goal.radius, 12, dt);
    const pitch = resolvePitch(goal);
    current.pitch = damp(current.pitch, pitch, 12, dt);
  }

  function zoom(factor) {
    changed = true;
    goal.radius = clamp(goal.radius * factor, near, far);
  }

  function span() {
    const [a, b] = pointers.values();
    return hypot(a.clientX - b.clientX, a.clientY - b.clientY) + 1;
  }

  function turning() {
    const [first] = pointers.values();
    return (
      pointers.size === 2 ||
      (pointers.size === 1 &&
        (!reserveTouch || first.pointerType !== "touch") &&
        dragged > 4)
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
      changed = true;
      if (before) zoom(before / span());
      goal.yaw -= (dx * 0.0055) / pointers.size;
      goal.pitch = clamp(
        goal.pitch + (dy * 0.0026) / pointers.size,
        minPitch,
        maxPitch,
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
    current,
    update,
    reset,
    get changed() {
      return changed;
    },
    get looking() {
      return turning();
    },
    dispose: () => events.abort(),
  };
}
