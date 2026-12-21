const { sqrt, hypot } = Math;

export function random(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Collects ProceduralSplats input arrays one Splat at a time. */
export function createSplats(capacity) {
  const centers = new Float32Array(capacity * 3),
    scales = new Float32Array(capacity * 3),
    colors = new Float32Array(capacity * 3),
    quaternions = new Float32Array(capacity * 4),
    opacities = new Float32Array(capacity);
  let count = 0;

  // `a` and `b` are the unit directions of the Splat's first two axes.
  function put(x, y, z, sx, sy, sz, r, g, b, opacity, a, c) {
    if (count === capacity) throw new Error("Too many splats for the scene");
    const i = count * 3,
      q = count * 4;
    centers[i] = x;
    centers[i + 1] = y;
    centers[i + 2] = z;
    scales[i] = sx;
    scales[i + 1] = sy;
    scales[i + 2] = sz;
    colors[i] = r;
    colors[i + 1] = g;
    colors[i + 2] = b;
    opacities[count++] = opacity;

    const nx = a[1] * c[2] - a[2] * c[1],
      ny = a[2] * c[0] - a[0] * c[2],
      nz = a[0] * c[1] - a[1] * c[0];
    const trace = a[0] + c[1] + nz;
    if (trace > 0) {
      const s = 2 * sqrt(trace + 1);
      quaternions[q] = (c[2] - ny) / s;
      quaternions[q + 1] = (nx - a[2]) / s;
      quaternions[q + 2] = (a[1] - c[0]) / s;
      quaternions[q + 3] = s / 4;
    } else if (a[0] > c[1] && a[0] > nz) {
      const s = 2 * sqrt(1 + a[0] - c[1] - nz);
      quaternions[q] = s / 4;
      quaternions[q + 1] = (c[0] + a[1]) / s;
      quaternions[q + 2] = (nx + a[2]) / s;
      quaternions[q + 3] = (c[2] - ny) / s;
    } else if (c[1] > nz) {
      const s = 2 * sqrt(1 + c[1] - a[0] - nz);
      quaternions[q] = (c[0] + a[1]) / s;
      quaternions[q + 1] = s / 4;
      quaternions[q + 2] = (ny + c[2]) / s;
      quaternions[q + 3] = (nx - a[2]) / s;
    } else {
      const s = 2 * sqrt(1 + nz - a[0] - c[1]);
      quaternions[q] = (nx + a[2]) / s;
      quaternions[q + 1] = (ny + c[2]) / s;
      quaternions[q + 2] = s / 4;
      quaternions[q + 3] = (a[1] - c[0]) / s;
    }
  }

  return {
    put,
    get remaining() {
      return capacity - count;
    },
    finish: () => ({ centers, scales, colors, quaternions, opacities }),
  };
}

/** A unit vector at right angles to `a`, turned about it by `spin`. */
export function across(a, spin) {
  const side = Math.abs(a[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  let x = a[1] * side[2] - a[2] * side[1],
    y = a[2] * side[0] - a[0] * side[2],
    z = a[0] * side[1] - a[1] * side[0];
  const l = hypot(x, y, z);
  x /= l;
  y /= l;
  z /= l;
  const c = Math.cos(spin),
    s = Math.sin(spin);
  return [
    x * c + (a[1] * z - a[2] * y) * s,
    y * c + (a[2] * x - a[0] * z) * s,
    z * c + (a[0] * y - a[1] * x) * s,
  ];
}
