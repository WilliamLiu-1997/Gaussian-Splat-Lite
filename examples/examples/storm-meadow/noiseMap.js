import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
} from "three";

/**
 * Smooth noise that tiles, in four independent channels, as RGBA8 pixels.
 * The first octave has `cells` cells a side. Each further octave is twice
 * as fine and half as strong.
 */
export function bakeNoise(size, cells, octaves = 1) {
  const sum = new Float32Array(size * size * 4);
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  let seed = 90217,
    weight = 1,
    total = 0;

  for (let octave = 0; octave < octaves; octave++, cells *= 2, weight /= 2) {
    const span = size / cells;
    const lattice = Float32Array.from({ length: cells * cells * 4 }, () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296;
    });
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const i = Math.floor(x / span),
          j = Math.floor(y / span),
          u = fade((x % span) / span),
          v = fade((y % span) / span);
        const a = 4 * (i + cells * j),
          b = 4 * (((i + 1) % cells) + cells * j),
          c = 4 * (i + cells * ((j + 1) % cells)),
          d = 4 * (((i + 1) % cells) + cells * ((j + 1) % cells));
        for (let k = 0; k < 4; k++) {
          const low = lattice[a + k] + (lattice[b + k] - lattice[a + k]) * u,
            high = lattice[c + k] + (lattice[d + k] - lattice[c + k]) * u;
          sum[4 * (x + y * size) + k] += weight * (low + (high - low) * v);
        }
      }
    total += weight;
  }
  return Uint8Array.from(sum, (value) => Math.round((255 * value) / total));
}

/** A repeating, mipmapped texture of square RGBA8 noise pixels. */
export function createNoiseMap(data) {
  const size = Math.sqrt(data.length / 4);
  const map = new DataTexture(data, size, size);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

/** Coordinates that put one cell of the 32-cell noise map on `length` units. */
export const cellsPer = (length) => 1 / (32 * length);
