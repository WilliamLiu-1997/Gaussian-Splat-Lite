import { DataTexture, LinearFilter, RGFormat, RepeatWrapping } from "three";
import { view } from "../../show/metres.js";

export function noiseTexture(data) {
  const tex = new DataTexture(data, 256, 256, RGFormat);
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.magFilter = tex.minFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// Sample the haze through the orbit pivot, on the plane normal to the view.
// Only the texture field is reconstructed here. The splats provide its lighting.
export function smokeAxes(camera, right, up) {
  const distance = Math.hypot(
    camera.position.x,
    camera.position.y - view.pivot,
    camera.position.z,
  );
  const scale = distance / Math.hypot(view.distance, view.pivot - view.eye);
  right.setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(scale);
  up.setFromMatrixColumn(camera.matrixWorld, 1).multiplyScalar(scale);
}

// Net travel of each noise octave in one show. Each lattice slice shifts
// the texture lookup by (37,17), so an integral z offset is seamless when
// (x + 37z, y + 17z) is a multiple of 256. Fit the rotated octaves to
// the mostly upward plume motion (0.8 across, 2.8 up in metres/s).
export const smokeDrift = [
  [
    [6, -18, -14],
    [12, -36, -28],
    [65, -67, 19],
    [176, -16, 16],
    [321, 189, 19],
    [290, 666, 6],
  ],
  [
    [-25, -53, -27],
    [34, -102, 6],
    [179, -153, 9],
    [475, -17, 1],
    [805, 529, -1],
    [762, 1810, 14],
  ],
];
