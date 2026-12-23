import { bakeNoise } from "../storm-meadow/noiseMap.js";

export const size = 1024;
export const span = 640;
const cell = span / size;
export const hills = [0.327, 0.271];

function sampler(data) {
  const mask = size - 1;
  return (x, z) => {
    const u = x / cell,
      v = z / cell;
    const i = Math.floor(u),
      j = Math.floor(v);
    const left = (i & mask) * 4,
      right = ((i + 1) & mask) * 4;
    const top = (j & mask) * size * 4,
      bottom = ((j + 1) & mask) * size * 4;
    const a =
      data[top + left] + (data[top + right] - data[top + left]) * (u - i);
    const b =
      data[bottom + left] +
      (data[bottom + right] - data[bottom + left]) * (u - i);
    return a + (b - a) * (v - j);
  };
}

export function bakeHills() {
  const noise = bakeNoise(size, 8, 2);
  const data = new Float32Array(noise.length);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = (noise[i] / 255 - 0.5) * 13;
  }

  // Keep both slopes so the sun can move without rebaking the terrain.
  const at = sampler(data);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = i * cell,
        z = j * cell;
      const k = (j * size + i) * 4;
      data[k + 1] = (at(x + cell, z) - at(x - cell, z)) / (2 * cell);
      data[k + 2] = (at(x, z + cell) - at(x, z - cell)) / (2 * cell);
      const rise = (h) => Math.max(0, h - data[k]);
      const cover =
        rise(at(x + 5, z)) +
        rise(at(x - 5, z)) +
        rise(at(x, z + 5)) +
        rise(at(x, z - 5));
      data[k + 3] = Math.max(0, 1 - cover * 0.08);
    }
  }
  return data;
}

// The two scales meet again only after hundreds of kilometres.
export function terrainHeight(data) {
  const at = sampler(data);
  return (x, z) => at(x, z) + at(x * hills[0], z * hills[1]);
}
