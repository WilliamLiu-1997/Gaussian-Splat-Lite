import { createSplats, random } from "../storm-meadow/splats.js";
import { preset } from "./preset.js";

const { cloudSpan: span, cloudCell: cell, cloudHeight } = preset;
const width = span / cell,
  levels = cloudHeight / cell;
const right = [1, 0, 0],
  up = [0, 1, 0];

// Accumulate optical depth in the same moving coordinates as the splats.
function bakeDensity({ centers, scales, opacities }) {
  const field = new Float32Array(width * width * levels);
  for (let i = preset.cirrus; i < opacities.length; i++) {
    const k = 3 * i;
    const x = centers[k] / cell + width / 2 - 0.5;
    const y = centers[k + 1] / cell - 0.5;
    const z = centers[k + 2] / cell + width / 2 - 0.5;
    const r = scales[k] / cell,
      h = scales[k + 1] / cell;
    const radius = Math.sqrt(6 * r * r + 2);
    const height = Math.sqrt(6 * h * h + 2);
    // Match the integrated opacity of the Gaussian with a compact (1 - d²)² kernel.
    const weight = (6.5625 * opacities[i] * r * r) / (radius * radius * height);
    const lo = Math.max(0, Math.ceil(y - height));
    const hi = Math.min(levels - 1, y + height);
    for (let j = lo; j <= hi; j++) {
      const cap = 1 - ((j - y) / height) ** 2;
      for (let v = Math.ceil(z - radius); v <= z + radius; v++) {
        const row = cap - ((v - z) / radius) ** 2;
        if (row <= 0) continue;
        const start = (j * width + ((v + width) % width)) * width;
        for (let u = Math.ceil(x - radius); u <= x + radius; u++) {
          const d = row - ((u - x) / radius) ** 2;
          if (d > 0) field[start + ((u + width) % width)] += d * d * weight;
        }
      }
    }
  }
  const density = new Uint8Array(field.length);
  for (let i = 0; i < field.length; i++)
    density[i] = Math.min(255, field[i] * preset.cloudDensityScale);
  return density;
}

// Wind draws out translucent trails above the heavier, lower clouds.
function cirrus(out) {
  const rand = random(8469);
  const [wx, , wz] = preset.wind.direction;
  const bands = 50,
    trails = 20;
  const points = preset.cirrus / (bands * trails);
  for (let i = 0; i < bands; i++) {
    const x = (rand() - 0.5) * span,
      z = (rand() - 0.5) * span;
    const base = 1400 + 300 * rand();
    const size = 1100 + 2100 * rand();
    const bend = rand() - 0.5;
    for (let j = 0; j < trails; j++) {
      const start = (rand() - 0.5) * size;
      const offset = (rand() - 0.5) * 900;
      const y = base + rand() * 126;
      const length = size * (0.22 + 0.47 * rand());
      const opacity = 0.014 + 0.052 * rand();
      for (let k = 0; k < points; k++) {
        const t = rand() + rand() - 1;
        const d = start + t * length;
        const across =
          offset * (1 + t * 0.24) +
          (bend * d * d) / size +
          150 * Math.sin(d * 0.0027 + i) +
          152 * (rand() - 0.5);
        const r = 5 + 16 * rand() ** 1.6;
        out.put(
          x + d * wx - across * wz,
          y + t * 110 + 55 * rand() + 42 * Math.sin(d * 0.004 + i),
          z + d * wz + across * wx,
          r * 4.4,
          r * 0.83,
          r * 1.4,
          1,
          1,
          1,
          opacity * (1 - t * t),
          preset.wind.direction,
          up,
        );
      }
    }
  }
}

export function growClouds() {
  const out = createSplats(preset.clouds);
  cirrus(out);
  const cumulus = out.remaining;

  const rand = random(2753);
  const turn = Math.PI * 2;
  const towers = [];
  let total = 0;
  for (let i = 0; i < 213; i++) {
    const x = (rand() - 0.5) * span,
      z = (rand() - 0.5) * span;
    const base = 470 + 350 * rand();
    const size = 275 + 970 * rand() ** 1.65;
    const rise = 0.22 + rand() ** 1.5 * 0.57;
    const angle = rand() * turn;
    const n = 4 + Math.floor(rand() * 9);
    for (let j = 0; j < n; j++) {
      const a = angle + j * 2.4;
      const d = Math.sqrt(j / n);
      // Keep the outer lobes low around a taller centre.
      const r = size * (0.34 + rand() * 0.36) * (1 - 0.46 * d);
      const h = r * rise * (0.68 + 0.55 * rand()) * (1 - 0.35 * d);
      const cx = x + Math.cos(a) * size * d * 1.12;
      const cz = z + Math.sin(a) * size * d * 0.65;
      total += r * r;
      towers.push({ x: cx, z: cz, base, r, h, total });
    }
  }

  // Each updraft has a common cloud base, a dense core and smaller rising lobes.
  function puff(x, y, z, r, h, base, count) {
    const radius = r * (0.32 + 0.12 * rand());
    const height = h * (0.36 + 0.13 * rand());
    const bottom = base + height * 1.4;
    out.put(
      x,
      Math.max(y, bottom),
      z,
      radius,
      height,
      radius,
      1,
      1,
      1,
      (0.16 + rand() * 0.22) / (1 + radius * 0.009),
      right,
      up,
    );

    let left = count - 1;
    const children = Math.min(left, 6);
    const start = rand() * turn;
    for (let j = 0; j < children; j++) {
      const budget = Math.ceil(left / (children - j));
      left -= budget;
      const a = start + j * 2.4 + 0.6 * rand();
      const v = rand() * 1.73 - 0.76;
      const f = 0.345 + rand() * 0.238;
      const reach = Math.sqrt(1 - v * v) * (0.29 + 0.43 * rand());
      puff(
        x + Math.cos(a) * r * reach + h * v * 0.28,
        y + v * h * 0.77,
        z + Math.sin(a) * r * reach,
        f * r,
        f * h,
        base,
        budget,
      );
    }
  }

  for (const t of towers) {
    const end = Math.round(cumulus * (1 - t.total / total));
    const count = out.remaining - end;
    if (count) puff(t.x, t.base + t.h * 0.58, t.z, t.r, t.h, t.base, count);
  }
  const clouds = out.finish();
  return { clouds, density: bakeDensity(clouds) };
}
