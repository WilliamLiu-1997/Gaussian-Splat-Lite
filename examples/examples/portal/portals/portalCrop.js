import { Box3, MathUtils, Vector2, Vector3 } from "three";
import { scaleSide } from "../bubble/bubbleSqueeze.js";

const planeNormal = new Vector3();

// Leave room between growth and shrink thresholds as the bubble moves on screen.
function previewCapacity(required, current, limit) {
  if (required > current || required <= current / 3)
    return Math.min(MathUtils.ceilPowerOfTwo(required), limit);
  return Math.min(current, limit);
}

// Project the tangent lines to the sphere in the XZ and YZ planes.
function projectBounds(box, sphere, camera) {
  const { center, radius } = sphere;
  const depth = -center.z;
  const p = camera.projectionMatrix.elements;
  if (depth > radius) {
    const tangentSq = (depth - radius) * (depth + radius);
    const dx = radius * Math.sqrt(center.x * center.x + tangentSq);
    const dy = radius * Math.sqrt(center.y * center.y + tangentSq);
    const x = center.x * depth;
    const y = center.y * depth;
    box.min.set(
      (p[0] * (x - dx)) / tangentSq - p[8],
      (p[5] * (y - dy)) / tangentSq - p[9],
      0,
    );
    box.max.set(
      (p[0] * (x + dx)) / tangentSq - p[8],
      (p[5] * (y + dy)) / tangentSq - p[9],
      0,
    );
    return;
  }

  // A sphere crossing the eye plane can project to unbounded coordinates.
  sphere.getBoundingBox(box);
  box.max.z = Math.min(box.max.z, -camera.near);
  box.applyMatrix4(camera.projectionMatrix);
}

// The contact hemisphere extends from the eye towards the center. Its film and
// displaced rim stay on that side of the eye plane, even when the camera looks sideways.
function clipCapBounds(box, end, camera) {
  const normal = scaleSide(
    planeNormal.subVectors(end.center, camera.position),
    end.squeeze,
    1 / (end.squeeze.z * end.squeeze.z),
  ).transformDirection(camera.matrixWorldInverse);
  const p = camera.projectionMatrix.elements;
  const a = normal.x / p[0];
  const b = normal.y / p[5];
  const c = a * p[8] + b * p[9] - normal.z;
  const { min, max } = box;
  min.x = Math.max(-1, min.x);
  min.y = Math.max(-1, min.y);
  max.x = Math.min(1, max.x);
  max.y = Math.min(1, max.y);
  // A visible screen ray satisfies a*x + b*y + c >= 0 in NDC.
  const bestX = a * (a >= 0 ? max.x : min.x);
  const bestY = b * (b >= 0 ? max.y : min.y);
  if (bestX + bestY + c < 0) return false;
  if (a > 0) min.x = Math.max(min.x, -(bestY + c) / a);
  if (a < 0) max.x = Math.min(max.x, -(bestY + c) / a);
  if (b > 0) min.y = Math.max(min.y, -(bestX + c) / b);
  if (b < 0) max.y = Math.min(max.y, -(bestX + c) / b);
  return true;
}

export function createPreviewCrop(renderer, camera) {
  const box = new Box3();
  const size = new Vector2();
  return function cropPreview(end, view, bounds) {
    const { target, film } = end;
    renderer.getDrawingBufferSize(size);
    projectBounds(box, bounds, camera);
    if (film.usesCap && !clipCapBounds(box, end, camera)) return false;
    const left = Math.max(0, Math.floor((1 + box.min.x) * size.x * 0.5) - 1);
    const top = Math.max(0, Math.floor((1 - box.max.y) * size.y * 0.5) - 1);
    const right = Math.min(
      size.x,
      Math.ceil((1 + box.max.x) * size.x * 0.5) + 1,
    );
    const bottom = Math.min(
      size.y,
      Math.ceil((1 - box.min.y) * size.y * 0.5) + 1,
    );
    if (right <= left || bottom <= top) return false;
    const width = right - left;
    const height = bottom - top;
    target.setSize(
      previewCapacity(width, target.width, size.x),
      previewCapacity(height, target.height, size.y),
    );
    target.viewport.set(0, 0, width, height);
    film.previewOrigin.set(left, top);
    view.setViewOffset(size.x, size.y, left, top, width, height);
    return true;
  };
}
