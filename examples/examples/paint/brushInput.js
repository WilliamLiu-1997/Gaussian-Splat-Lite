import { Raycaster, Vector2 } from "three";

export function bindBrush(canvas, camera, getMesh, stamp) {
  const pointer = new Vector2();
  const raycaster = new Raycaster();
  const previous = new Vector2();
  let firstPress;
  let activePointer;
  let paintButton;
  let dragging = false;

  function nearFirstPress(event) {
    return (
      Math.hypot(
        event.clientX - firstPress.clientX,
        event.clientY - firstPress.clientY,
      ) <= 5
    );
  }

  function paint(x, y, rect) {
    pointer.set(
      ((x - rect.left) / rect.width) * 2 - 1,
      1 - ((y - rect.top) / rect.height) * 2,
    );
    if (Math.abs(pointer.x) > 1 || Math.abs(pointer.y) > 1) return;
    const mesh = getMesh();
    if (!mesh?.isInitialized) return;
    raycaster.setFromCamera(pointer, camera);
    const [hit] = raycaster.intersectObject(mesh, false);
    if (hit) stamp(hit.point);
  }

  canvas.addEventListener(
    "pointerdown",
    (event) => {
      if (!event.isPrimary || (event.button !== 0 && event.button !== 2)) {
        firstPress = undefined;
        return;
      }
      if (
        !firstPress ||
        event.button !== firstPress.button ||
        event.pointerType !== firstPress.pointerType ||
        event.timeStamp - firstPress.timeStamp > 500 ||
        !nearFirstPress(event)
      ) {
        firstPress = event;
        return;
      }
      firstPress = undefined;
      event.stopImmediatePropagation();
      canvas.setPointerCapture(event.pointerId);
      activePointer = event.pointerId;
      paintButton = event.buttons;
      dragging = false;
      previous.set(event.clientX, event.clientY);
    },
    true,
  );

  canvas.addEventListener("pointermove", (event) => {
    if (
      firstPress &&
      event.buttons & firstPress.buttons &&
      !nearFirstPress(event)
    )
      firstPress = undefined;
    if (event.pointerId !== activePointer || !(event.buttons & paintButton))
      return;
    const dx = event.clientX - previous.x;
    const dy = event.clientY - previous.y;
    const distance = Math.hypot(dx, dy);
    const rect = canvas.getBoundingClientRect();
    if (!dragging) {
      if (distance < 3) return;
      dragging = true;
      paint(previous.x, previous.y, rect);
    }
    const steps = Math.ceil(distance / 6);
    for (let i = 1; i <= steps; i++) {
      paint(previous.x + (dx * i) / steps, previous.y + (dy * i) / steps, rect);
    }
    previous.set(event.clientX, event.clientY);
  });

  canvas.addEventListener("pointercancel", () => {
    firstPress = undefined;
  });
  canvas.addEventListener("lostpointercapture", (event) => {
    if (event.pointerId === activePointer) activePointer = undefined;
  });
}
