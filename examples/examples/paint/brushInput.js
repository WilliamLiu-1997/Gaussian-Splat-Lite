import { Vector2 } from "three";
import { bindEditPress } from "../shared/editPress.js";

export function bindBrush(canvas, points) {
  const previous = new Vector2();
  let activePointer;
  let paintButton;
  let dragging = false;

  function sample(x, y, rect) {
    const point = new Vector2(
      ((x - rect.left) / rect.width) * 2 - 1,
      1 - ((y - rect.top) / rect.height) * 2,
    );
    if (Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1) points.push(point);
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
      sample(previous.x, previous.y, rect);
    }
    const steps = Math.ceil(distance / 6);
    for (let i = 1; i <= steps; i++) {
      sample(
        previous.x + (dx * i) / steps,
        previous.y + (dy * i) / steps,
        rect,
      );
    }
    previous.set(event.clientX, event.clientY);
  });

  canvas.addEventListener("lostpointercapture", (event) => {
    if (event.pointerId === activePointer) activePointer = undefined;
  });
}
