import * as THREE from "three";
import { junkShop } from "../../shared/models.js";

/**
 * What the Reveal example tunes for one scene. `center` and `range` are in
 * world units. `layout` is written in the effect's authoring frame
 * (revealSettings.js), which SplatReveal scales and moves onto them; Y is up.
 */
export const junkShopReveal = {
  model: junkShop,
  view: {
    position: new THREE.Vector3(1.10069, 5.79898, 19.08222),
    target: new THREE.Vector3(-0.07825, 2.27335, 0.38185),
  },
  reveal: {
    center: new THREE.Vector3(-0.4, 2.3, 0.3),
    range: 10.18,
    seed: 237473572,
    layout: {
      // Axis weights of the distance the wave and the light paths measure.
      metric: new THREE.Vector3(0.96, 0.82, 0.84),
      // The lights enter and leave on a ring around this point.
      orbitCenter: new THREE.Vector3(-0.4, 2.3, -1.4),
      // Splats under `top` are ground. Paths start from it only outside the
      // footprint and above `bottom`, raised to `pathHeight`.
      floor: { top: 0.22, bottom: -0.12, footprint: 7.3, pathHeight: 0.12 },
      // Each path bends through a random point of this box.
      guide: new THREE.Box3(
        new THREE.Vector3(-1.5, 1.15, 0.8),
        new THREE.Vector3(1.2, 3.4, 2.3),
      ),
      minPathHeight: 0.4,
    },
  },
};
