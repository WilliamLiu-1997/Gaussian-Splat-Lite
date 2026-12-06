import { MathUtils, Vector2 } from "three";

const heldKeys = new Set([
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "ShiftLeft",
  "ShiftRight",
  "ControlLeft",
  "ControlRight",
]);
// Dragging the thumb this far past its travel, roughly beyond the ring, runs.
const stickRunReach = 1.5;

export function bindWalkInput(canvas, stick, jumpButton, requestFrame) {
  const events = new AbortController();
  function listen(target, type, listener) {
    target.addEventListener(type, listener, { signal: events.signal });
  }

  const keys = new Set();
  // Where the walker wants to look, in radians; the head turns towards it.
  const look = { yaw: 0, pitch: 0 };
  const axis = new Vector2();
  const thumb = stick.firstElementChild;
  let stickId = null;
  let stickRun = false;
  let lookId = null;
  let lastX = 0;
  let lastY = 0;
  let jumpQueued = false;

  function turn(dx, dy, sensitivity) {
    look.yaw -= dx * sensitivity;
    look.pitch = MathUtils.clamp(look.pitch - dy * sensitivity, -1.5, 1.5);
    requestFrame();
  }

  function releaseStick() {
    stickId = null;
    stickRun = false;
    axis.set(0, 0);
    thumb.style.transform = "";
    stick.classList.remove("running");
  }

  function moveStick(event) {
    const { x, y, width, height } = stick.getBoundingClientRect();
    const radius = (width - thumb.offsetWidth) / 2;
    axis
      .set(event.clientX - x - width / 2, event.clientY - y - height / 2)
      .divideScalar(radius);
    stickRun = axis.length() > stickRunReach;
    axis.clampLength(0, 1);
    stick.classList.toggle("running", stickRun);
    thumb.style.transform = `translate(${axis.x * radius}px, ${axis.y * radius}px)`;
  }

  listen(stick, "pointerdown", (event) => {
    if (stickId !== null) return;
    stickId = event.pointerId;
    canvas.focus();
    stick.setPointerCapture(stickId);
    moveStick(event);
  });
  listen(stick, "pointermove", (event) => {
    if (event.pointerId === stickId) moveStick(event);
  });
  listen(stick, "lostpointercapture", (event) => {
    if (event.pointerId === stickId) releaseStick();
  });

  listen(jumpButton, "pointerdown", (event) => {
    event.preventDefault();
    jumpQueued = true;
  });

  listen(canvas, "pointerdown", (event) => {
    if (
      event.button !== 0 ||
      lookId !== null ||
      document.pointerLockElement === canvas
    )
      return;
    canvas.focus();
    lookId = event.pointerId;
    lastX = event.clientX;
    lastY = event.clientY;
    canvas.setPointerCapture(lookId);
    if (event.pointerType === "mouse")
      canvas.requestPointerLock?.()?.catch(() => {});
  });
  listen(canvas, "pointermove", (event) => {
    if (event.pointerId !== lookId || document.pointerLockElement === canvas)
      return;
    turn(event.clientX - lastX, event.clientY - lastY, 0.005);
    lastX = event.clientX;
    lastY = event.clientY;
  });
  listen(canvas, "lostpointercapture", (event) => {
    if (event.pointerId === lookId) lookId = null;
  });
  listen(document, "mousemove", (event) => {
    if (document.pointerLockElement === canvas)
      turn(event.movementX, event.movementY, 0.0023);
  });
  listen(document, "pointerlockchange", () => {
    lookId = null;
    keys.clear();
  });

  listen(canvas, "keydown", (event) => {
    if (event.code === "Space") {
      event.preventDefault();
      if (!event.repeat) jumpQueued = true;
      return;
    }
    if (!heldKeys.has(event.code)) return;
    event.preventDefault();
    keys.add(event.code);
  });
  listen(window, "keyup", (event) => keys.delete(event.code));
  listen(canvas, "blur", () => keys.clear());
  listen(window, "blur", () => {
    keys.clear();
    releaseStick();
    lookId = null;
  });

  const pressed = (key, other) => Number(keys.has(key) || keys.has(other));
  return {
    look,
    dispose() {
      events.abort();
      releaseStick();
    },
    /** Fills `direction` with the walk input: x to the right, y backwards, length up to 1. */
    readMove(direction) {
      return direction
        .copy(axis)
        .add({
          x: pressed("KeyD", "ArrowRight") - pressed("KeyA", "ArrowLeft"),
          y: pressed("KeyS", "ArrowDown") - pressed("KeyW", "ArrowUp"),
        })
        .clampLength(0, 1);
    },
    get running() {
      return stickRun || pressed("ShiftLeft", "ShiftRight") === 1;
    },
    /** True while Ctrl is held. */
    get crouching() {
      return pressed("ControlLeft", "ControlRight") === 1;
    },
    /** True once per press of Space or the jump button. */
    takeJump() {
      const queued = jumpQueued;
      jumpQueued = false;
      return queued;
    },
  };
}
