import { MathUtils } from "three";

const { clamp, damp } = MathUtils;
const near = 2.2,
  far = 24,
  rest = 10;

/** Look round the bird and zoom. The view swings back once released. */
export function lookInput(viewport) {
  const events = new AbortController();
  const { signal } = events;
  const fingers = new Map();
  let yaw = 0,
    pitch = 0,
    target = rest,
    turning = false,
    idle = 0;
  const look = { yaw: 0, pitch: 0, ahead: 1, distance: rest };

  const zoom = (factor) => {
    target = clamp(target * factor, near, far);
  };
  function swing(dx, dy) {
    const { height } = viewport.getBoundingClientRect();
    yaw -= (dx / height) * 4.2;
    pitch = clamp(pitch - (dy / height) * 2.6, -1.15, 1.1);
    idle = 0;
  }

  function press(event) {
    if (event.pointerType === "touch")
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    else if (event.button === 2) {
      turning = true;
      viewport.setPointerCapture(event.pointerId);
    }
  }
  function move(event) {
    if (turning) swing(event.movementX, event.movementY);
    const finger = fingers.get(event.pointerId);
    if (!finger) return;
    const dx = event.clientX - finger.x,
      dy = event.clientY - finger.y;
    const other = [...fingers.values()].find((f) => f !== finger);
    if (other) {
      const before = Math.hypot(finger.x - other.x, finger.y - other.y);
      const after = Math.hypot(
        event.clientX - other.x,
        event.clientY - other.y,
      );
      zoom(before / Math.max(1, after));
      swing(dx / 2, dy / 2);
    }
    finger.x = event.clientX;
    finger.y = event.clientY;
  }
  function release(event) {
    fingers.delete(event.pointerId);
    if (event.button === 2 || event.type === "pointercancel") turning = false;
  }
  function wheel(event) {
    event.preventDefault();
    const pixels = event.deltaY * (event.deltaMode ? 32 : 1);
    zoom(Math.exp(clamp(pixels, -120, 120) * 0.0016));
  }

  viewport.addEventListener("pointerdown", press, { signal });
  viewport.addEventListener("pointermove", move, { signal });
  viewport.addEventListener("pointerup", release, { signal });
  viewport.addEventListener("pointercancel", release, { signal });
  viewport.addEventListener("wheel", wheel, { signal, passive: false });
  viewport.addEventListener("contextmenu", (event) => event.preventDefault(), {
    signal,
  });

  return Object.assign(look, {
    update(dt) {
      if (!turning && fingers.size < 2) {
        idle += dt;
        // Come back the short way round.
        yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
        if (idle > 0.35) {
          yaw = damp(yaw, 0, 3, dt);
          pitch = damp(pitch, 0, 3, dt);
        }
      }
      look.yaw = damp(look.yaw, yaw, 14, dt);
      look.pitch = damp(look.pitch, pitch, 14, dt);
      look.ahead = Math.max(0, Math.cos(look.yaw / 2)) ** 4;
      look.distance = damp(look.distance, target, 9, dt);
    },
    reset() {
      yaw = pitch = look.yaw = look.pitch = 0;
      target = look.distance = rest;
      turning = false;
      fingers.clear();
    },
    dispose: () => events.abort(),
  });
}
