import { ProceduralSplats, SplatMesh } from "gaussian-splat-lite";
import { Group, Quaternion, Vector3 } from "three";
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

// The duck as splats: ellipsoids, each covered with flat splats.
function shape() {
  const centers = [];
  const scales = [];
  const colors = [];
  const quaternions = [];
  const normal = new Vector3();
  const face = new Vector3(0, 0, 1);
  const rotation = new Quaternion();
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  function ellipsoid(center, radii, color, count, tilt = 0) {
    const [rx, ry, rz] = radii;
    const size = (2.6 * Math.max(...radii)) / Math.sqrt(count);
    const c = Math.cos(tilt);
    const s = Math.sin(tilt);
    for (let i = 0; i < count; i++) {
      const y = 1 - (2 * (i + 0.5)) / count;
      const ring = Math.sqrt(1 - y * y);
      const x = ring * Math.cos(i * goldenAngle);
      const z = ring * Math.sin(i * goldenAngle);
      centers.push(
        center[0] + c * rx * x - s * ry * y,
        center[1] + s * rx * x + c * ry * y,
        center[2] + rz * z,
      );
      normal
        .set((c * x) / rx - (s * y) / ry, (s * x) / rx + (c * y) / ry, z / rz)
        .normalize();
      rotation
        .setFromUnitVectors(face, normal)
        .toArray(quaternions, quaternions.length);
      scales.push(size, size, size * 0.28);
      const light = 0.78 + 0.22 * (0.8 * normal.y - 0.6 * normal.x);
      colors.push(color[0] * light, color[1] * light, color[2] * light);
    }
  }

  const yellow = [1, 0.84, 0.15];
  ellipsoid([-0.02, 0.09, 0], [0.36, 0.22, 0.24], yellow, 1200);
  ellipsoid([-0.29, 0.18, 0], [0.18, 0.09, 0.13], yellow, 320, -0.48);
  ellipsoid([0.19, 0.33, 0], [0.2, 0.2, 0.19], yellow, 850);
  ellipsoid([0.375, 0.3, 0], [0.14, 0.047, 0.115], [1, 0.43, 0.08], 330);
  for (const side of [-1, 1]) {
    ellipsoid(
      [-0.07, 0.13, side * 0.2],
      [0.19, 0.094, 0.062],
      [1, 0.75, 0.11],
      360,
      -0.15,
    );
    ellipsoid(
      [0.277, 0.38, side * 0.16],
      [0.029, 0.032, 0.022],
      [0.12, 0.085, 0.06],
      90,
    );
    ellipsoid(
      [0.284, 0.391, side * 0.179],
      [0.008, 0.008, 0.004],
      [1, 1, 0.94],
      30,
    );
  }

  return {
    centers: new Float32Array(centers),
    scales: new Float32Array(scales),
    colors: new Float32Array(colors),
    quaternions: new Float32Array(quaternions),
  };
}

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
    draw() {
      const mesh = new SplatMesh({ splats: new ProceduralSplats(shape()) });
      object.add(mesh);
      return mesh;
    },
  };
}
