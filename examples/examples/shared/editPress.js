export function bindEditPress(canvas, onPress, signal) {
  let firstPress;

  function nearFirstPress(event) {
    return (
      Math.hypot(
        event.clientX - firstPress.clientX,
        event.clientY - firstPress.clientY,
      ) <= 5
    );
  }

  canvas.addEventListener(
    "pointerdown",
    (event) => {
      if (!event.isPrimary || event.button < 0 || event.button > 2) {
        firstPress = undefined;
        return;
      }
      if (event.button === 1) event.preventDefault();
      const doublePress =
        firstPress &&
        event.button === firstPress.button &&
        event.pointerType === firstPress.pointerType &&
        event.timeStamp - firstPress.timeStamp <= 500 &&
        nearFirstPress(event);
      if (event.button === 1 || event.ctrlKey || doublePress) {
        firstPress = undefined;
        onPress(event);
      } else {
        firstPress = event;
      }
    },
    { capture: true, signal },
  );

  canvas.addEventListener(
    "pointermove",
    (event) => {
      if (
        firstPress &&
        event.buttons & firstPress.buttons &&
        !nearFirstPress(event)
      )
        firstPress = undefined;
    },
    { signal },
  );

  canvas.addEventListener(
    "pointercancel",
    () => {
      firstPress = undefined;
    },
    { signal },
  );
}
