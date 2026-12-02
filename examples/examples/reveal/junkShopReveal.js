import * as THREE from "three";
import { junkShop } from "../shared/models.js";

export const junkShopReveal = {
  model: junkShop,
  view: {
    position: new THREE.Vector3(1.10069, 5.79898, 19.08222),
    target: new THREE.Vector3(-0.07825, 2.27335, 0.38185),
  },
  reveal: {
    bounds: new THREE.Box3(
      new THREE.Vector3(-7.4, 0, -6.7),
      new THREE.Vector3(6.6, 4.6, 7.3),
    ),
    seed: 237473572,
  },
};
