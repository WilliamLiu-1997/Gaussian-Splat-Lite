import { GaussianSplatRenderer } from "gaussian-splat-lite";
import { Frustum, Matrix4, Sphere } from "three";

import { cornerFill } from "../bubble/bubbleSqueeze.js";
import { syncLodCamera } from "../maps/lodCamera.js";
import { mapEye } from "./crossing.js";
import { createPreviewCrop } from "./portalCrop.js";
import { renderThrough } from "./portalPreview.js";

export function createPortalView(renderer, camera) {
  const splats = new GaussianSplatRenderer({ renderer, depthTest: false });
  const view = camera.clone();
  const frustum = new Frustum();
  const projection = new Matrix4();
  const bounds = new Sphere();
  const cropPreview = createPreviewCrop(renderer, camera);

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
    // Include the extra diagonal extent of a compressed opening.
    const diagonal = Math.sqrt(
      2 / (1 + Math.sqrt(1 - cornerFill(end.squeeze))),
    );
    const radius =
      end.film.group.scale.x * 1.35 * Math.max(1.04, extent) * diagonal;
    bounds.set(end.center, radius);
    if (!frustum.intersectsSphere(bounds)) return;
    bounds.center.applyMatrix4(camera.matrixWorldInverse);
    view.copy(camera, false);
    mapEye(camera.position, end, exit, view.position);
    syncLodCamera(exit.map.anchor, view, exit.map.body.metre);
    if (!cropPreview(end, view, bounds)) return;

    const previewSplats =
      end.map.splats === exit.map.splats ? splats : exit.map.splats;
    renderThrough(renderer, end, exit, camera.position, view, previewSplats);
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
