import { DataTexture, LinearFilter, MathUtils, RGFormat, Vector2 } from "three";
import { texture, uniform } from "three/tsl";
import { preset } from "./preset.js";

const { smoothstep, clamp } = MathUtils;
const { max, min, ceil, floor, round } = Math;
const size = 160,
  cell = 0.25,
  span = size * cell;

// Each wing sheds moving air along the flight path. It reaches the canopy
// after a short delay, spreads outwards and is carried off by the crosswind.
export function createDownwash() {
  const velocity = new Float32Array(size * size * 2);
  const pixels = new Uint8Array(velocity.length).fill(128);
  const map = new DataTexture(pixels, size, size, RGFormat);
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;
  const origin = uniform(new Vector2());
  const [wx, , wz] = preset.wind.direction;
  const trail = [];
  let time = 0;

  function spread(p) {
    const age = time - p.arrival;
    if (age <= 0) return;
    const ramp = smoothstep(age, 0, p.rise);
    const fade = 1 - smoothstep(age, 0.08, 0.94);
    const rebound =
      smoothstep(age, 0.6, 0.94) * (1 - smoothstep(age, 0.94, 1.32));
    const radius = p.radius + age * 1.22;
    const force = (p.strength * (ramp * fade - 0.12 * rebound)) / radius;
    const drift = age * p.wind;
    const outward = p.side * age * (1.12 - 0.4 * age);
    const x = p.x + wx * drift - p.dz * outward;
    const z = p.z + wz * drift + p.dx * outward;
    const u = (x - origin.value.x) / cell - 0.5;
    const v = (z - origin.value.y) / cell - 0.5;
    const r = radius / cell;
    const across = p.side * (0.77 + 0.48 * age);
    const vx = (p.dx - p.dz * across) * force;
    const vz = (p.dz + p.dx * across) * force;
    for (let j = max(1, ceil(v - r)); j <= min(size - 2, floor(v + r)); j++) {
      for (let i = max(1, ceil(u - r)); i <= min(size - 2, floor(u + r)); i++) {
        const q = 1 - ((i - u) ** 2 + (j - v) ** 2) / (r * r);
        if (q <= 0) continue;
        const k = 2 * (j * size + i);
        velocity[k] += vx * q * q;
        velocity[k + 1] += vz * q * q;
      }
    }
  }

  function update(dt, wrists, flight, downstroke) {
    const { position, yaw, height, forward, thrust, speed } = flight;
    time += dt;
    if (height < 3.8 && forward) {
      const dx = -Math.sin(yaw),
        dz = -Math.cos(yaw);
      const steps = ceil(forward / 0.45);
      const step = forward / steps;
      for (const [side, wing] of wrists) {
        const h = height + wing.y;
        const lift = 1 - smoothstep(h, 1.35, 3.8);
        const strength =
          step * lift * (0.277 + 0.046 * thrust + downstroke * 0.091);
        for (let i = 0; i < steps; i++) {
          const behind = (i + 0.5) * step;
          trail.push({
            x: position.x + wing.x - dx * behind,
            z: position.z + wing.z - dz * behind,
            arrival:
              time -
              (dt * behind) / forward +
              max(0, h - 0.87) * min(0.071, 0.5 / speed),
            rise: min(0.14, 0.85 / speed),
            dx,
            dz,
            side,
            strength,
            wind: flow.wind,
            radius: 1.48 + 0.3 * thrust,
          });
        }
      }
    }
    if (!trail.length) return;
    origin.value.set(
      round(position.x / cell) * cell - span / 2,
      round(position.z / cell) * cell - span / 2,
    );
    velocity.fill(0);
    let count = 0;
    for (const p of trail) {
      if (time - p.arrival > 1.32) continue;
      spread(p);
      trail[count++] = p;
    }
    trail.length = count;
    for (let i = 0; i < pixels.length; i++)
      pixels[i] = 128 + round(127 * clamp(velocity[i], -1, 1));
    map.needsUpdate = true;
  }

  const flow = {
    wind: 0,
    update,
    reset() {
      trail.length = 0;
      pixels.fill(128);
      map.needsUpdate = true;
    },
    lean: (xz) =>
      texture(map, xz.sub(origin).div(span))
        .level(0)
        .xy.sub(128 / 255)
        .mul(255 / 127),
    dispose: () => map.dispose(),
  };
  return flow;
}
