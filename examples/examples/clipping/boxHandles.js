import { MathUtils, Plane, Raycaster, Vector2, Vector3 } from "three";
import { createHandleCubes } from "./handleCubes.js";

const directions = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];
for (const x of [-1, 1])
  for (const y of [-1, 1]) for (const z of [-1, 1]) directions.push([x, y, z]);

export function createBoxHandles(edit, box, camera, state, accent) {
  const cubes = createHandleCubes(edit, accent);
  const overlay = document.createElement("div");
  overlay.className = "box-handles";
  state.renderer.domElement.after(overlay);

  const raycaster = new Raycaster();
  const pointer = new Vector2();
  const plane = new Plane();
  const start = new Vector3();
  const point = new Vector3();
  const origin = new Vector3();
  const halfSize = new Vector3();
  const viewUp = new Vector3();
  let drag;

  function pointerRay(event) {
    const rect = overlay.getBoundingClientRect();
    pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((event.clientY - rect.top) / rect.height) * 2,
    );
    raycaster.setFromCamera(pointer, camera);
    return raycaster.ray;
  }

  function begin(event, direction, face) {
    if (drag || event.button !== 0 || !event.isPrimary) return;
    const ray = pointerRay(event);
    const handle = point.copy(direction).multiply(box.scale).add(box.position);
    plane.normal.copy(ray.direction);
    if (face)
      plane.normal.addScaledVector(direction, -direction.dot(ray.direction));
    // A face pointing straight at the camera uses vertical dragging for depth.
    const endOn = plane.normal.lengthSq() < 0.0025;
    if (endOn) {
      camera.getWorldDirection(plane.normal);
      viewUp.setFromMatrixColumn(camera.matrixWorld, 1);
    }
    plane.setFromNormalAndCoplanarPoint(plane.normal.normalize(), handle);
    if (!ray.intersectPlane(plane, start)) return;
    origin.copy(box.position);
    halfSize.copy(box.scale);
    drag = { pointerId: event.pointerId, direction, endOn };
    state.controls.enabled = false;
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event) {
    if (event.pointerId !== drag?.pointerId) return;
    if (!pointerRay(event).intersectPlane(plane, point)) return;
    point.sub(start);
    const { direction, endOn } = drag;
    if (endOn) {
      const distance = point.dot(viewUp);
      point.copy(direction).multiplyScalar(distance);
    }
    for (const axis of ["x", "y", "z"]) {
      const sign = direction[axis];
      if (!sign) continue;
      const size = Math.max(0.001, halfSize[axis] + sign * point[axis] * 0.5);
      box.scale[axis] = size;
      box.position[axis] = origin[axis] + sign * (size - halfSize[axis]);
    }
    state.requestFrame();
  }

  function finish(event) {
    if (event.pointerId !== drag?.pointerId) return;
    drag = undefined;
    state.controls.enabled = true;
    state.requestFrame();
  }

  const handles = directions.map((components) => {
    const direction = new Vector3(...components);
    const face = direction.lengthSq() === 1;
    const size = face
      ? new Vector3(...components.map((axis) => (axis === 0 ? 20 : 7)))
      : new Vector3(14, 14, 14);
    const cube = cubes.add();
    const label = components
      .map((sign, i) => sign && `${sign > 0 ? "+" : "−"}${"XYZ"[i]}`)
      .filter(Boolean)
      .join(" ");
    const button = document.createElement("button");
    button.type = "button";
    button.hidden = true;
    button.className = face ? "box-handle face" : "box-handle";
    button.setAttribute(
      "aria-label",
      `Resize ${label} ${face ? "face" : "corner"}`,
    );
    button.addEventListener("pointerdown", (event) =>
      begin(event, direction, face),
    );
    button.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
      event.preventDefault();
      const delta = point
        .copy(box.scale)
        .multiply(direction)
        .multiplyScalar(event.key === "ArrowUp" ? 0.05 : -0.05);
      box.position.add(delta);
      box.scale.add(delta.multiply(direction));
      state.requestFrame();
    });
    for (const event of ["pointerenter", "pointerleave", "focus", "blur"]) {
      button.addEventListener(event, state.requestFrame);
    }
    overlay.append(button);
    return { button, direction, cube, size };
  });
  overlay.addEventListener("pointermove", move);
  overlay.addEventListener("lostpointercapture", finish);

  return {
    update() {
      camera.updateMatrixWorld();
      const pixelScale =
        2 / (camera.projectionMatrix.elements[5] * overlay.clientHeight);
      const centerDepth = -point
        .copy(box.position)
        .applyMatrix4(camera.matrixWorldInverse).z;
      const radius = Math.max(box.scale.x, box.scale.y, box.scale.z);
      const opacity =
        drag || centerDepth <= camera.near
          ? 1
          : MathUtils.clamp(
              (radius / (centerDepth * pixelScale) - 60) / 40,
              0,
              1,
            );
      cubes.setOpacity(opacity);
      for (const { button, direction, cube, size } of handles) {
        cube.position.copy(direction).multiply(box.scale).add(box.position);
        point.copy(cube.position).applyMatrix4(camera.matrixWorldInverse);
        const depth = -point.z;
        cube.visible =
          opacity > 0 && depth >= camera.near && depth <= camera.far;
        button.hidden = !cube.visible;
        if (button.hidden) continue;
        cube.scale.copy(size).multiplyScalar(depth * pixelScale);
        cubes.highlight(
          cube,
          direction === drag?.direction ||
            button.matches(":hover, :focus-visible"),
        );
        point.applyMatrix4(camera.projectionMatrix);
        button.style.left = `${(point.x + 1) * 50}%`;
        button.style.top = `${(1 - point.y) * 50}%`;
        button.style.zIndex = String(Math.round(100000 / depth));
      }
    },
    dispose() {
      overlay.remove();
      cubes.dispose();
    },
  };
}
