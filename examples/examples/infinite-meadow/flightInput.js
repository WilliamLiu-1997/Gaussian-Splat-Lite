import { MathUtils } from "three";

const keys = {
  KeyA: "left",
  KeyD: "right",
  KeyW: "up",
  KeyS: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
  ShiftLeft: "boost",
  ShiftRight: "boost",
};

// A neutral centre for level flight, with fine control just beyond it.
function steer(v) {
  const t = MathUtils.clamp((Math.abs(v) - 0.09) / 0.8, 0, 1);
  return Math.sign(v) * t * (0.52 + 0.48 * t);
}

export function flightInput(viewport) {
  const events = new AbortController();
  const { signal } = events;
  const down = new Set();
  let x = 0,
    y = 0,
    held = false,
    burst = 0,
    touch;

  function level() {
    x = y = 0;
    held = false;
    touch = undefined;
  }
  function reset() {
    level();
    burst = 0;
    down.clear();
  }
  function aim(event) {
    // The right button and a second finger look round instead.
    if (!event.isPrimary || event.buttons & 2) return;
    const box = viewport.getBoundingClientRect();
    if (event.pointerType === "touch") {
      if (!touch) return;
      const dx = event.clientX - touch.x;
      const dy = touch.y - event.clientY;
      if (Math.hypot(dx, dy) > 8) touch.dragged = true;
      const reach = Math.min(box.width, box.height) * 0.28;
      x = steer(dx / reach);
      y = steer(dy / reach);
    } else {
      x = steer((2 * (event.clientX - box.left)) / box.width - 1);
      y = steer(1 - (2 * (event.clientY - box.top)) / box.height);
    }
  }
  function press(event) {
    if (!event.isPrimary) level();
    if (event.button !== 0 || !event.isPrimary) return;
    viewport.setPointerCapture(event.pointerId);
    if (event.pointerType === "touch") {
      touch = { x: event.clientX, y: event.clientY, dragged: false, time: 0 };
    } else {
      aim(event);
      held = true;
      burst = 0.65;
    }
  }
  function release(event) {
    if (!event.isPrimary || event.button !== 0) return;
    if (touch) {
      if (!touch.dragged && !held) burst = 0.65;
      level();
    } else held = false;
  }
  function key(event) {
    const action = keys[event.code];
    if (!action) return;
    if (event.type === "keyup") {
      down.delete(action);
      return;
    }
    if (
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.target.closest?.("input, select, button")
    )
      return;
    event.preventDefault();
    if (action !== "boost") x = y = 0;
    down.add(action);
  }

  viewport.addEventListener("pointermove", aim, { signal });
  viewport.addEventListener("pointerdown", press, { signal });
  viewport.addEventListener("pointerup", release, { signal });
  for (const type of ["pointerleave", "pointercancel"])
    viewport.addEventListener(
      type,
      (event) => {
        if (event.isPrimary) level();
      },
      { signal },
    );
  window.addEventListener("keydown", key, { signal });
  window.addEventListener("keyup", key, { signal });
  window.addEventListener("blur", reset, { signal });

  return {
    read(dt) {
      if (touch && !touch.dragged) {
        touch.time += dt;
        if (touch.time > 0.28) held = true;
      }
      const fast = held || burst > 0 || down.has("boost");
      burst = Math.max(0, burst - dt);
      return {
        turn: Number(down.has("right")) - Number(down.has("left")) || x,
        lift: Number(down.has("up")) - Number(down.has("down")) || y,
        fast,
      };
    },
    reset,
    dispose: () => events.abort(),
  };
}
