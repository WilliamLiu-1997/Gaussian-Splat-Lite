const { sin, cos, PI } = Math;
const degrees = PI / 180;

function direction(azimuth, elevation = 0) {
  const a = azimuth * degrees,
    e = elevation * degrees;
  return [sin(a) * cos(e), sin(e), -cos(a) * cos(e)];
}

// Everything that belongs to this island of dunes. Azimuths turn clockwise
// from -Z, the way the camera faces at first. Swap these values to stage
// another scene.
export const preset = {
  // The camera circles this point, `near` to `far` metres away from it.
  pivot: { x: 0, y: 4, z: -16 },
  distance: 16.5,
  near: 10,
  far: 20,
  pitch: 7.5 * degrees,
  fov: 50,
  // The sun stands behind the break in the clouds, low over the sea.
  sun: direction(18, 16),
  wind: { direction: direction(108), speed: 6.5 },
  sea: -5,
  // The dunes end in a cliff about this far from the pivot.
  shore: 50,
  // Area covered by the terrain map: x0, z0, x1, z1.
  bounds: [-63, -79, 63, 47],
  cell: 0.2,
  // Dunes as x, z, radius along x, radius along z, height.
  mounds: [
    [-4.05, -7, 5.4, 3.8, 3.05],
    [-8.6, -16.4, 7.3, 5.4, 3.85],
    [-1.5, -17.7, 4, 4, 1.46],
    [-8.6, -32, 8.5, 6, 3.72],
    [5, -44, 16, 8, -1.55],
    [12.6, -21.5, 7.5, 6.6, 4.15],
    [5.4, -12.1, 5.1, 4.25, 2.9],
    [-22, -22, 8, 7, 1.6],
    [26, -12, 8, 7, 3.5],
    [25, -32, 8, 6, 3.6],
    [-28, -6, 8, 7, 3.2],
    [-13, 3, 7, 5, 2.8],
    [11, 7, 8, 6, 3.2],
    [-2, 12, 9, 5, 2.4],
    [-24, -54, 9, 6, 2.4],
    [-12, -49, 8, 5.5, 2.85],
    [-3, -40, 6, 5, 1.85],
    [9, -64, 18, 10, -2.05],
    [25, -43, 8, 5, 2.4],
    [36, -48, 9, 7, 2.8],
  ],
  splats: 3_000_000,
  motes: 138_000,
  seeds: 2_000,
};
