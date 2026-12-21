const { exp, floor, min, max, sqrt, hypot } = Math;

function hash(i, j) {
  let h = Math.imul(i, 1597334677) ^ Math.imul(j, 3812015801);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 13)) & 65535) / 32767.5 - 1;
}

const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);

/** Smooth value noise in -1..1. */
export function noise(x, y) {
  const i = floor(x),
    j = floor(y),
    u = fade(x - i),
    v = fade(y - j);
  const a = hash(i, j),
    b = hash(i + 1, j),
    c = hash(i, j + 1),
    d = hash(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function dunes({ mounds, pivot, shore, sea }) {
  return (x, z) => {
    let y =
      0.9 * noise(x * 0.045 + 11, z * 0.05) +
      0.35 * noise(x * 0.11, z * 0.13 + 5) +
      // Hummocks keep the crests from running smooth.
      0.24 * noise(x * 0.36 + 3, z * 0.33) +
      0.1 * noise(x * 0.8, z * 0.74 + 7);
    for (const [cx, cz, rx, rz, h] of mounds)
      y += h * exp(-(((x - cx) / rx) ** 2) - ((z - cz) / rz) ** 2);

    // Soften the meadow around its two-metre level before the coastal drop.
    y = 2 + (y - 2) * 0.75;

    // The land is an island that ends in a cliff all the way round.
    const edge =
      hypot(x - pivot.x, z - pivot.z) -
      shore -
      5 * noise(x * 0.04 + 3.3, z * 0.04);
    const k = min(1, max(0, edge / 7));
    return y + (sea - 3 - y) * k * k * (3 - 2 * k);
  };
}

/** Bilinear lookups in a baked map: `at(x, z, channel)`. */
export function sampler({ data, width, depth, x0, z0, cell }) {
  return (x, z, channel = 0) => {
    const u = min(width - 1.001, max(0, (x - x0) / cell)),
      v = min(depth - 1.001, max(0, (z - z0) / cell));
    const i = floor(u),
      j = floor(v),
      k = 4 * (i + j * width) + channel,
      row = 4 * width;
    const a = data[k] + (data[k + 4] - data[k]) * (u - i),
      b = data[k + row] + (data[k + row + 4] - data[k + row]) * (u - i);
    return a + (b - a) * (v - j);
  };
}

/**
 * Sample the dunes into one map: height, sunlight reaching the grass past
 * the other dunes, open sky, and how squarely the ground faces the sun. The
 * shaders and the page read the same map.
 */
export function bakeTerrain(preset) {
  const [x0, z0, x1, z1] = preset.bounds,
    { cell, sun } = preset;
  const width = Math.round((x1 - x0) / cell) + 1,
    depth = Math.round((z1 - z0) / cell) + 1;
  const data = new Float32Array(width * depth * 4);
  const height = dunes(preset);
  for (let j = 0; j < depth; j++)
    for (let i = 0; i < width; i++)
      data[4 * (i + j * width)] = height(x0 + i * cell, z0 + j * cell);
  const map = { data, width, depth, x0, z0, cell };
  const at = sampler(map);

  for (let j = 0; j < depth; j++)
    for (let i = 0; i < width; i++) {
      const x = x0 + i * cell,
        z = z0 + j * cell,
        y = at(x, z);
      const dx = (at(x + cell, z) - at(x - cell, z)) / (2 * cell),
        dz = (at(x, z + cell) - at(x, z - cell)) / (2 * cell);
      const facing =
        (sun[1] - dx * sun[0] - dz * sun[2]) / sqrt(1 + dx * dx + dz * dz);
      // A wide penumbra: the sun is a break in the clouds, not a point.
      let lit = 1;
      for (let t = 1.5; t < 110 && lit > 0; t *= 1.16) {
        const gap = y + 0.5 + sun[1] * t - at(x + sun[0] * t, z + sun[2] * t);
        lit = min(lit, gap / (0.11 * t));
      }
      let open = 0;
      for (let a = 0; a < 8; a++) {
        const ax = Math.cos(a * 0.7854),
          az = Math.sin(a * 0.7854);
        let rise = 0;
        for (const t of [2, 5, 11, 24])
          rise = max(rise, (at(x + ax * t, z + az * t) - y) / t);
        open += 1 - min(1, rise * 1.6);
      }
      const k = 4 * (i + j * width);
      data[k + 1] = max(0, lit);
      data[k + 2] = open / 8;
      data[k + 3] = min(1, max(0, (facing + 0.05) / 0.6));
    }
  return map;
}

/** First point where a ray meets the ground, or null. */
export function castRay(at, origin, ray, far) {
  let t0 = 0;
  for (let t = 0.5; t < far; t += max(0.2, t * 0.012)) {
    const below = (s) =>
      origin.y + ray.y * s < at(origin.x + ray.x * s, origin.z + ray.z * s);
    if (below(t)) {
      let t1 = t;
      for (let k = 0; k < 8; k++) {
        const mid = (t0 + t1) / 2;
        if (below(mid)) t1 = mid;
        else t0 = mid;
      }
      return {
        x: origin.x + ray.x * t1,
        z: origin.z + ray.z * t1,
        distance: hypot(ray.x * t1, ray.z * t1),
      };
    }
    t0 = t;
  }
  return null;
}
