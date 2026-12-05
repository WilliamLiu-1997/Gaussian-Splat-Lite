import { GaussianSplatRenderer } from "gaussian-splat-lite";
import { Frustum, Matrix4, Sphere, Vector3 } from "three";

import { scaleSide } from "../bubble/bubbleSqueeze.js";
import { syncLodCamera } from "../maps/lodCamera.js";
import { mapEye } from "./crossing.js";
import { createPreviewCrop } from "./portalCrop.js";

const shellOffset = new Vector3();

// Measure the eye offset in the unstretched shell shared by both ends.
function shellDistance(eye, end) {
  return scaleSide(
    shellOffset.subVectors(eye, end.center),
    end.squeeze,
    1 / end.squeeze.z,
  ).length();
}

export function createPortalView(renderer, camera) {
  const view = camera.clone();
  const splats = new GaussianSplatRenderer({ renderer, depthTest: false });
  const frustum = new Frustum();
  const projection = new Matrix4();
  const bounds = new Sphere();
  const cropPreview = createPreviewCrop(renderer, camera);
  const offset = new Vector3();
  const clip = new Matrix4();

  function updateFrustum() {
    frustum.setFromProjectionMatrix(
      projection.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
      camera.coordinateSystem,
      camera.reversedDepth,
    );
  }

  function seesFilm(end, motion) {
    // Include the halo, the dust plume and up to 60 ms of spark velocity lag.
    const radius = end.film.group.scale.x;
    const lag = 0.06 * end.size * motion.velocity.length();
    bounds.set(end.center, 3 * radius * Math.max(1, motion.extent) + lag);
    return frustum.intersectsSphere(bounds);
  }

  function draw(end, exit, extent) {
    const r = end.film.group.scale.x;
    // Cover the initial ripple and the wider silhouette during impact.
    bounds.set(end.center, r * 1.35 * Math.max(1.04, extent));
    if (!frustum.intersectsSphere(bounds)) return;
    bounds.center.applyMatrix4(camera.matrixWorldInverse);

    // Stream the remote scan from the same angle and position that the player sees through the bubble.
    view.copy(camera, false);
    mapEye(camera.position, end, exit, view.position);
    syncLodCamera(exit.map.anchor, view, exit.map.metre);
    if (!cropPreview(end, view, bounds)) return;
    // Draw the bubble's own Splats into this view too, on the same pixels. Beyond twice
    // the radius the eye maps in front of the far bubble and the twin sits on it; closer
    // in it keeps a quarter scale so it never collapses onto the view.
    const ratio = exit.size / end.size;
    const d = shellDistance(camera.position, end);
    const scale = Math.max((1 - (2 * r) / d) * ratio, 0.25 * ratio);
    const twin = end.film.placeTwin(camera.position, view.position, scale);
    const { scene, source } = exit.map;
    scaleSide(
      offset.subVectors(view.position, exit.center),
      exit.squeeze,
      1 / exit.squeeze.z,
    );
    exit.center.toArray(clip.elements, 0);
    clip.elements[3] = (r * ratio) ** 2;
    exit.squeeze.toArray(clip.elements, 4);
    offset.toArray(clip.elements, 8);
    source.setParameter("exitClip", clip);
    const previous = renderer.getRenderTarget();
    const previewSplats =
      end.map.splats === exit.map.splats ? splats : exit.map.splats;
    scene.add(previewSplats, twin);
    try {
      renderer.setRenderTarget(end.target);
      renderer.render(scene, view);
    } finally {
      if (end.map === exit.map) source.deleteParameter("exitClip");
      view.clearViewOffset();
      renderer.setRenderTarget(previous);
      previewSplats.removeFromParent();
      twin.removeFromParent();
    }
  }
  return {
    splats,
    updateFrustum,
    seesFilm,
    draw,
    dispose() {
      splats.dispose();
    },
  };
}
