import { SplatMesh } from "gaussian-splat-lite";
import { SphereGeometry } from "three";
import { createRimSource, rimMotion } from "./bubbleSplats.js";
import {
  contactWidth,
  createContactSource,
  rimSegments,
} from "./contactRim.js";
import { createFilmMaterial } from "./filmMaterial.js";
import { createDustSource, dustMotion } from "./spaceDust.js";

/** The modifiers of the bubble's Splats: the rim, the floating dust and the contact rim. */
export const bubbleModifiers = [rimMotion, dustMotion, contactWidth];

function mesh(splats, modifier) {
  const result = new SplatMesh({ splats, editable: false, raycastable: false });
  result.setShaderModifiers([modifier]);
  return result;
}

// All ends share geometry and encoded Splats. Each view owns its mesh uniforms.
export function createBubbleAssets() {
  const sphere = new SphereGeometry(1, 64, 40);
  const cap = new SphereGeometry(
    1,
    rimSegments,
    4,
    0,
    2 * Math.PI,
    0,
    Math.PI / 2,
  );
  cap.rotateX(Math.PI / 2);
  const rim = createRimSource();
  const dust = createDustSource();
  const contact = createContactSource();
  let material;
  return {
    sphere,
    cap,
    filmMaterial(target) {
      material ??= createFilmMaterial(target);
      return material;
    },
    rim: () => mesh(rim, rimMotion),
    dust: () => mesh(dust, dustMotion),
    contact: () => mesh(contact, contactWidth),
    dispose() {
      material?.dispose();
      for (const asset of [sphere, cap, rim, dust, contact]) asset.dispose();
    },
  };
}
