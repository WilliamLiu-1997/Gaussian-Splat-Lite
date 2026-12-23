import { DataTexture, LinearFilter, RGFormat, Vector2 } from "three";
import { texture, uniform } from "three/tsl";

const { hypot, exp, min, max, floor, ceil, round } = Math;

/** A two-component field of damped, coupled springs under the grass. */
export function createWake(pivot, span, followBrush = false) {
  const size = round(span / 0.16),
    cell = span / size;
  const origin = uniform(new Vector2(pivot.x - span / 2, pivot.z - span / 2));
  const row = 2 * size;
  const lean = new Float32Array(row * size),
    speed = new Float32Array(row * size),
    pixels = new Uint8Array(row * size).fill(128);
  const map = new DataTexture(pixels, size, size, RGFormat);
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;
  let left = size,
    right = 0,
    top = size,
    bottom = 0;

  // Only update the moving patch and the cells that can feel it next.
  function include(i, j, radius) {
    left = max(1, min(left, i - radius));
    right = min(size - 2, max(right, i + radius));
    top = max(1, min(top, j - radius));
    bottom = min(size - 2, max(bottom, j + radius));
  }

  // Shift by whole cells to keep existing strokes fixed in the world.
  function follow(x, z) {
    const offset = (d) => (Math.abs(d) > span / 4 ? round(d / cell) : 0);
    const dx = offset(x - origin.value.x - span / 2);
    const dz = offset(z - origin.value.y - span / 2);
    if (!dx && !dz) return;
    origin.value.x += dx * cell;
    origin.value.y += dz * cell;
    if (right < left) return;

    const x1 = max(1, left - dx),
      x2 = min(size - 2, right - dx);
    const z1 = max(1, top - dz),
      z2 = min(size - 2, bottom - dz);
    const shift = (values, empty) => {
      for (let j = 0; j < size; j++) {
        const start = (dz < 0 ? size - 1 - j : j) * row;
        if (start < z1 * row || start > z2 * row || x2 < x1) {
          values.fill(empty, start, start + row);
        } else {
          const src = start + dz * row + 2 * dx;
          values.copyWithin(start + 2 * x1, src + 2 * x1, src + 2 * (x2 + 1));
          values.fill(empty, start, start + 2 * x1);
          values.fill(empty, start + 2 * (x2 + 1), start + row);
        }
      }
    };
    shift(lean, 0);
    shift(speed, 0);
    shift(pixels, 128);
    left = x1;
    right = x2;
    top = z1;
    bottom = z2;
    map.needsUpdate = true;
  }

  function press(x, z, radius, rate, firm, dx, dz) {
    if (followBrush) follow(x, z);
    const u = (x - origin.value.x) / cell,
      v = (z - origin.value.y) / cell;
    const reach = ceil((1.6 * radius) / cell);
    include(floor(u), floor(v), reach);
    for (
      let j = max(top, floor(v) - reach);
      j <= min(bottom, floor(v) + reach);
      j++
    )
      for (
        let i = max(left, floor(u) - reach);
        i <= min(right, floor(u) + reach);
        i++
      ) {
        const ox = ((i + 0.5 - u) * cell) / radius,
          oz = ((j + 0.5 - v) * cell) / radius;
        const falloff = 1 - (ox * ox + oz * oz) / 2.25;
        if (falloff <= 0) continue;
        const pull = 1 - exp(-rate * falloff * falloff);
        // Remove the forward component from the radial push on a stroke.
        const along = ox * dx + oz * dz;
        const sx = ox - along * dx,
          sz = oz - along * dz;
        const spread = 0.88 / max(0.38, hypot(sx, sz));
        const k = 2 * i + j * row;
        lean[k] += ((0.72 * dx + sx * spread) * firm - lean[k]) * pull;
        lean[k + 1] += ((0.72 * dz + sz * spread) * firm - lean[k + 1]) * pull;
        speed[k] *= 1 - pull;
        speed[k + 1] *= 1 - pull;
      }
  }

  return {
    comb(a, b, firm) {
      const dx = b.x - a.x,
        dz = b.z - a.z,
        length = hypot(dx, dz);
      // Two neighbouring rays can hit opposite sides of a valley.
      const distance = min(a.distance, b.distance);
      if (!length || length > 0.35 * distance) return;

      // At grazing angles even a short stroke can cross several brush widths.
      const radius = min(span / 8, max(0.34, 0.062 * distance));
      const steps = ceil(length / radius);
      const rate = (1.65 * length) / (radius * steps);
      for (let i = 0; i < steps; i++) {
        const t = (i + 0.5) / steps;
        press(
          a.x + dx * t,
          a.z + dz * t,
          radius,
          rate,
          firm,
          dx / length,
          dz / length,
        );
      }
    },
    part(point, dt) {
      press(
        point.x,
        point.z,
        min(span / 8, 0.088 * point.distance),
        18 * dt,
        1,
        0,
        0,
      );
    },
    update(dt) {
      if (right < left) return;
      const damping = exp(-3.8 * dt);
      const coupling = (0.85 / cell) ** 2;
      for (let j = top; j <= bottom; j++)
        for (let k = j * row + 2 * left; k < j * row + 2 * (right + 1); k++) {
          const laplace =
            lean[k - 2] +
            lean[k + 2] +
            lean[k - row] +
            lean[k + row] -
            4 * lean[k];
          speed[k] =
            (speed[k] + dt * (coupling * laplace - 14 * lean[k])) * damping;
        }
      const x1 = left,
        x2 = right,
        z1 = top,
        z2 = bottom;
      left = top = size;
      right = bottom = 0;
      for (let j = z1; j <= z2; j++)
        for (let i = x1; i <= x2; i++) {
          const first = j * row + 2 * i;
          for (let k = first; k <= first + 1; k++) {
            lean[k] += dt * speed[k];
            if (lean[k] ** 2 + (speed[k] * 0.15) ** 2 < 0.00001)
              lean[k] = speed[k] = 0;
            else include(i, j, 1);
            pixels[k] = 128 + round(127 * max(-1, min(1, lean[k])));
          }
        }
      map.needsUpdate = true;
    },
    lean: (xz) =>
      texture(map, xz.sub(origin).div(span))
        .level(0)
        .xy.sub(128 / 255)
        .mul(255 / 127),
    dispose: () => map.dispose(),
  };
}
