import { ProceduralSplats, SplatMesh } from "gaussian-splat-lite";
import { Group, Vector3 } from "three";
import { createFloat } from "./float.js";

// How the duck floats: four spheres for its body and one for its head, which
// rights it when it tips over. Its breast holds on to the water harder than
// its tapered tail, so it turns into a current. It is heavy at the bottom.
const buoyancy = {
  floats: [
    [0.16, 0.055, 0.095, 0.175, 1.3],
    [0.16, 0.055, -0.095, 0.175, 1.3],
    [-0.16, 0.055, 0.095, 0.175, 0.7],
    [-0.16, 0.055, -0.095, 0.175, 0.7],
    [0.19, 0.33, 0, 0.19, 1.3],
  ],
  center: new Vector3(0, -0.085, 0),
  inertia: new Vector3(0.029, 0.052, 0.046),
  bumpers: [
    [-0.2, 0, 0.27],
    [0.24, 0, 0.28],
  ],
};

// A rubber duck that floats in the fluid: object is where it is.
export function createDuck(fluid) {
  const object = new Group();
  const { reset, update } = createFloat(object, fluid, buoyancy);
  return {
    object,
    reset,
    update,
    // Its splats, as a new mesh that goes along with it. A mesh belongs to
    // the renderer that has drawn it: another renderer needs another one.
    draw(data) {
      const mesh = new SplatMesh({ splats: new ProceduralSplats(data) });
      object.add(mesh);
      return mesh;
    },
  };
}
