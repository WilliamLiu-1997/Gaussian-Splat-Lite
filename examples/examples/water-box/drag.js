import { Plane, Raycaster, Vector2, Vector3 } from "three";
import { bindEditPress } from "../shared/editPress.js";

// What the edit gesture does depends on action(): "shake" moves the
// container, and "sea" sends sea waves the way of every stroke.
export function bindBoxDrag(
  { renderer, controls },
  camera,
  glass,
  motion,
  action,
) {
  const canvas = renderer.domElement;
  const events = new AbortController();
  const { signal } = events;
  const ray = new Raycaster();
  ray.layers.enableAll();
  const uv = new Vector2();
  const plane = new Plane(new Vector3(0, 1, 0));
  const point = new Vector3();
  const offset = new Vector2();
  let pointer;
  let doing;

  function aim(event) {
    const rect = canvas.getBoundingClientRect();
    uv.set(
      (2 * (event.clientX - rect.left)) / rect.width - 1,
      1 - (2 * (event.clientY - rect.top)) / rect.height,
    );
    ray.setFromCamera(uv, camera);
  }

  bindEditPress(
    canvas,
    (event) => {
      aim(event);
      const kind = action();
      if (kind === "shake") {
        const [hit] = ray.intersectObject(glass, true);
        if (!hit) return;
        plane.constant = -hit.point.y;
        offset.set(
          hit.point.x - glass.parent.position.x,
          hit.point.z - glass.parent.position.z,
        );
        motion.moveTo(glass.parent.position.x, glass.parent.position.z);
      } else {
        plane.constant = 0;
        if (!ray.ray.intersectPlane(plane, point)) return;
        motion.sweep(point.x, point.z);
      }
      doing = kind;
      event.stopImmediatePropagation();
      controls.enabled = false;
      pointer = event.pointerId;
      canvas.setPointerCapture(pointer);
    },
    signal,
  );
  canvas.addEventListener(
    "pointermove",
    (event) => {
      if (pointer !== event.pointerId) return;
      aim(event);
      if (!ray.ray.intersectPlane(plane, point)) return;
      if (doing === "shake")
        motion.moveTo(point.x - offset.x, point.z - offset.y);
      else motion.sweep(point.x, point.z);
    },
    { signal },
  );

  function stop() {
    if (doing === "sea") motion.release();
    doing = undefined;
  }
  function release(event) {
    if (event.pointerId !== pointer) return;
    pointer = undefined;
    controls.enabled = true;
    stop();
  }
  canvas.addEventListener("pointerup", release, { signal });
  canvas.addEventListener("pointercancel", release, { signal });
  canvas.addEventListener("lostpointercapture", release, { signal });
  return () => {
    events.abort();
    stop();
    if (pointer !== undefined) {
      canvas.releasePointerCapture(pointer);
      controls.enabled = true;
    }
  };
}
