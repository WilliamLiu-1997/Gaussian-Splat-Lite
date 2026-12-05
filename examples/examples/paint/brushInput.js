import { Raycaster, Vector2 } from "three";
import { bindEditPress } from "../shared/editPress.js";

export function bindBrush(canvas, camera, getMesh, stamp) {
  const pointer = new Vector2();
  const raycaster = new Raycaster();
  const previous = new Vector2();
  let activePointer;
  let paintButton;
  let dragging = false;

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

  bindEditPress(canvas, (event) => {
    event.stopImmediatePropagation();
    canvas.setPointerCapture(event.pointerId);
    activePointer = event.pointerId;
    paintButton = event.buttons;
    dragging = false;
    previous.set(event.clientX, event.clientY);
  });

  canvas.addEventListener("pointermove", (event) => {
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

  canvas.addEventListener("lostpointercapture", (event) => {
    if (event.pointerId === activePointer) activePointer = undefined;
  });
}
