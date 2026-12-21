import { Vector3 } from "three";
import { castRay } from "./terrain.js";

const { hypot, min, max, ceil } = Math;

/** Sample the stroke on screen so it follows the crests it passes over. */
export function createHand(camera, viewport, wake, at, far, isLooking) {
  const events = new AbortController(),
    { signal } = events;
  const ray = new Vector3();
  const canopy = (x, z) => at(x, z) + 0.29;
  let last;
  let pressed = false;

  function ground(u, v) {
    ray
      .set(2 * u - 1, 1 - 2 * v, 0.5)
      .unproject(camera)
      .sub(camera.position)
      .normalize();
    return castRay(canopy, camera.position, ray, far);
  }

  function clear() {
    last = undefined;
    pressed = false;
  }

  function move(event) {
    if (!event.isPrimary) return;
    if (isLooking()) return clear();
    const box = viewport.getBoundingClientRect();
    const u = (event.clientX - box.left) / box.width,
      v = (event.clientY - box.top) / box.height,
      time = event.timeStamp;
    if (last) {
      const du = u - last.u,
        dv = v - last.v;
      const travel = hypot(du * camera.aspect, dv);
      const speed = (1000 * travel) / max(4, min(80, time - last.time));
      const firm = 0.34 + 0.66 * min(1, speed / 0.85);
      const steps = ceil(travel / 0.018);
      let a = ground(last.u, last.v);
      for (let i = 1; i <= steps; i++) {
        const b = ground(last.u + (du * i) / steps, last.v + (dv * i) / steps);
        if (a && b) wake.comb(a, b, firm);
        a = b;
      }
    }
    last = { u, v, time };
  }

  viewport.addEventListener("pointermove", move, { signal });
  viewport.addEventListener(
    "pointerdown",
    (event) => {
      if (!event.isPrimary || event.button !== 0) return;
      last = undefined;
      move(event);
      pressed = true;
    },
    { signal },
  );
  for (const type of ["pointerup", "pointercancel", "pointerleave"])
    viewport.addEventListener(type, clear, { signal });

  return {
    update(dt, now) {
      if (isLooking()) clear();
      if (pressed && last && now - last.time > 65) {
        const point = ground(last.u, last.v);
        if (point) wake.part(point, dt);
      }
    },
    dispose: () => events.abort(),
  };
}
