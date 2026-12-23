import { Data3DTexture, LinearFilter, RedFormat, RepeatWrapping } from "three";
import { texture3D, vec3 } from "three/tsl";
import { random } from "./splats.js";

const span = 480,
  size = 256,
  cell = span / size;
const step = 0.4;
// Keep the launch time of the oldest visible wisp plus both interpolation samples.
const frames = Math.ceil(4.1 / step) + 2;

/** Each batch has its own random origins, speeds, shapes and lifetimes. */
function paint(pixels, frame, seed) {
  pixels.fill(128);
  for (let batch = frame - Math.ceil(10.5 / step); batch < frame; batch++) {
    const rand = random(seed + batch);
    for (let i = 0; i < 180; i++) {
      const x = rand() * size,
        z = rand() * size;
      const elapsed = (frame - batch - rand()) * step;
      const age = elapsed / (4.5 + 6 * rand());
      const cx = x + ((rand() - 0.5) * 3.6 * elapsed) / cell;
      const cz = z + ((rand() - 0.5) * 2.4 * elapsed) / cell;
      const rx = ((3.5 + rand() * 10) / cell) * (0.64 + 0.58 * age);
      const rz = ((8 + rand() * 11) / cell) * (0.68 + 0.52 * age);
      const shear = (rand() - 0.5) * 1.5;
      const peak = (70 + rand() * 54) * (rand() < 0.5 ? -1 : 1);
      if (age >= 1) continue;
      const strength = peak * Math.sin(Math.PI * age) ** 2;

      for (let j = Math.ceil(cz - rz); j <= cz + rz; j++) {
        const v = (j - cz) / rz;
        const center = cx + shear * rx * v;
        const row = ((j + size) % size) * size;
        for (let k = Math.ceil(center - rx); k <= center + rx; k++) {
          const u = (k - center) / rx;
          const f = 1 - u * u - v * v;
          if (f > 0) pixels[row + ((k + size) % size)] += strength * f * f;
        }
      }
    }
  }
}

export function createGusts() {
  const seed = Math.floor(Math.random() * 4294967296);
  const pixels = new Uint8ClampedArray(size * size * frames);
  const map = new Data3DTexture(
    new Uint8Array(pixels.buffer),
    size,
    size,
    frames,
  );
  map.wrapS = map.wrapT = map.wrapR = RepeatWrapping;
  map.minFilter = map.magFilter = LinearFilter;
  map.format = RedFormat;
  let last;

  function update(time) {
    const next = Math.floor(time / step) + 1;
    if (next === last) return;
    const first = last === next - 1 ? next : next - frames + 1;
    for (let frame = first; frame <= next; frame++) {
      const offset = ((frame + frames) % frames) * size * size;
      paint(pixels.subarray(offset, offset + size * size), frame, seed);
    }
    last = next;
    map.needsUpdate = true;
  }

  function sample(p, time) {
    const uv = vec3(p.div(span), time.div(step).add(0.5).div(frames));
    return texture3D(map, uv).level(0).r;
  }

  return { sample, update, dispose: () => map.dispose() };
}
