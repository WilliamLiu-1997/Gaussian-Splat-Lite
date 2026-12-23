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
    [-4.7, -7.5, 6.5, 4.35, 3.2],
    [-9.4, -17.6, 8.8, 6.1, 5.506],
    [5.6, -12.5, 6.1, 4.9, 2.84],
    [13.4, -23.2, 9.1, 6.9, 5.775],
    [-8.6, -32.8, 10.3, 7, 3.91],
    [3, -43, 15, 8, -1.55],
    [-26, -7, 10.5, 8, 3.1],
    [28, -11, 9.5, 8.5, 3.3],
    [-13, 5.5, 9, 6.4, 2.8],
    [9, 9, 11, 7.3, 3.05],
    [-21, -52, 12.5, 7.4, 2.45],
    [-4, -48, 8.5, 6.1, 2.15],
    [25, -40, 10.4, 7, 3.1],
    [38, -50, 10, 8.1, 2.7],
  ],
  splats: 3_000_000,
  motes: 138_000,
  seeds: 2_000,
};
