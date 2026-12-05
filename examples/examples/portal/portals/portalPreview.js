import {
  ColorManagement,
  HalfFloatType,
  Matrix4,
  RenderTarget,
  Vector3,
} from "three";
import { scaleSide } from "../bubble/bubbleSqueeze.js";

export function createTarget() {
  return new RenderTarget(1, 1, {
    type: HalfFloatType,
    depthBuffer: false,
    colorSpace: ColorManagement.workingColorSpace,
  });
}

const shellOffset = new Vector3();

// Measure the eye offset in the unstretched shell shared by both ends.
function shellDistance(eye, end) {
  return scaleSide(
    shellOffset.subVectors(eye, end.center),
    end.squeeze,
    1 / end.squeeze.z,
  ).length();
}

const offset = new Vector3();
const clip = new Matrix4();

export function renderThrough(
  renderer,
  end,
  exit,
  eye,
  destination,
  previewSplats,
) {
  const r = end.film.group.scale.x;
  const ratio = exit.size / end.size;
  const { scene, source } = exit.map;
  // The twin supplies this opening's own rim and particles on the same screen pixels.
  const d = shellDistance(eye, end);
  const scale = Math.max((1 - (2 * r) / d) * ratio, 0.25 * ratio);
  const twin = end.film.placeTwin(eye, destination.position, scale);
  scaleSide(
    offset.subVectors(destination.position, exit.center),
    exit.squeeze,
    1 / exit.squeeze.z,
  );
  exit.center.toArray(clip.elements, 0);
  clip.elements[3] = (r * ratio) ** 2;
  exit.squeeze.toArray(clip.elements, 4);
  offset.toArray(clip.elements, 8);
  source.setParameter("exitClip", clip);
  const previous = renderer.getRenderTarget();
  scene.add(previewSplats, twin);
  try {
    renderer.setRenderTarget(end.target);
    renderer.render(scene, destination);
  } finally {
    if (end.map === exit.map) source.deleteParameter("exitClip");
    renderer.setRenderTarget(previous);
    previewSplats.removeFromParent();
    twin.removeFromParent();
  }
}
