import { random } from "./splats.js";

export const waveCycles = 12;

/** Two phases of a seamless, directional wave spectrum. */
export function bakeWaves() {
  const size = 512,
    mask = size - 1;
  const rand = random(9909);
  const field = new Float32Array(size * size * 2);
  const wavelength = size / waveCycles;
  const step = (2 * Math.PI) / wavelength;
  let energy = 0;

  // A packet is a short group of curved crests. Wrap its footprint across
  // the edges so wavelength and heading can vary continuously.
  for (let n = 0; n < 256; n++) {
    const cx = Math.floor(rand() * size),
      cy = Math.floor(rand() * size);
    const radius = Math.round(wavelength * (1.15 + 1.49 * rand()));
    const angle = (rand() + rand() - 1) * 0.79;
    const frequency = 0.53 + 1.06 * rand();
    const k = step * frequency;
    const dx = k * Math.sin(angle),
      dy = k * Math.cos(angle);
    const bend = ((rand() - 0.5) * 1.25 * k) / radius;
    const stretch = ((rand() - 0.5) * 0.55 * k) / radius;
    const phase = rand() * 2 * Math.PI;
    const amplitude = 1 / frequency;
    const radius2 = radius * radius;

    for (let j = -radius; j <= radius; j++) {
      const row = ((cy + j) & mask) * size;
      const rowPhase = phase + (dy + stretch * j) * j;
      const half = Math.floor(Math.sqrt(radius2 - j * j));
      for (let i = -half; i <= half; i++) {
        const p = rowPhase + (dx + bend * i) * i;
        const u = 1 - (i * i + j * j) / radius2;
        const weight = u * u * u * amplitude;
        const ix = 2 * (row + ((cx + i) & mask));
        field[ix] += weight * Math.sin(p);
        field[ix + 1] += weight * Math.cos(p);
        energy += weight * weight;
      }
    }
  }

  // Store both heights and curvatures together. Only the final ray hit
  // needs the two gradients from the slope texture.
  const gain = 0.138 * Math.sqrt((2 * size * size) / energy);
  const waves = new Uint8ClampedArray(size * size * 4);
  const slopes = new Uint8ClampedArray(waves.length);
  const pack = (value) => 255 * (0.5 + gain * value);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const k = j * size + i;
      for (let q = 0; q < 2; q++) {
        const h = field[2 * k + q];
        const left = field[2 * (j * size + ((i - 1) & mask)) + q];
        const right = field[2 * (j * size + ((i + 1) & mask)) + q];
        const below = field[2 * (((j - 1) & mask) * size + i) + q];
        const above = field[2 * (((j + 1) & mask) * size + i) + q];
        waves[4 * k + q] = pack(h);
        waves[4 * k + 2 + q] = pack(
          (4 * h - left - right - below - above) / (step * step),
        );
        slopes[4 * k + 2 * q] = pack((right - left) / (2 * step));
        slopes[4 * k + 2 * q + 1] = pack((above - below) / (2 * step));
      }
    }
  return {
    waves: new Uint8Array(waves.buffer),
    slopes: new Uint8Array(slopes.buffer),
  };
}
