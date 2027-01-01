import { DataTexture, LinearFilter, Vector3 } from "three";
import { unit, view } from "../show/metres.js";
import { duration, nextIndex, score } from "../show/score.js";
import { flightPoint, liftSignature } from "./ascent.js";
import { sites } from "./launch-sites.js";
import { chord, createTransport, extinction } from "./smoke-transport.js";

// Reconstruct the last few seconds of smoke in world space. This keeps a
// seek, a paused orbit and a live performance identical, without retaining
// old screen pixels or reading any render target back from the GPU.
const lifetime = 25;
const breaks = score
  .flatMap((lane) => lane.events)
  .filter((e) => e.exposure > 0.08)
  .sort((a, b) => a.at - b.at);
const width = 80,
  height = 50;
const hanging = new Set([
  "willow",
  "shidare",
  "diadem",
  "kamuro",
  "brocade",
  "silkShower",
]);
const clusters = new Set(["banrai", "senrin", "bunpo", "ukimoyo", "crackle"]);
const clamp = (x) => Math.min(1, Math.max(0, x));
// Fix each deposit in world space at its birth. Use the same muzzle
// clock as the rack lights. A dark ascent does not draw a smoke line.
const copperLight = [1, 0.52, 0.24],
  silverLight = [0.86, 0.91, 1];
const wakes = sites.flatMap((rack) =>
  rack.pulses.map((p) => ({
    ...rack.sockets[5 + p.column],
    at: p.at,
    span: p.span,
    strength: p.strength,
  })),
);
for (const e of breaks) {
  if (!e.launch) continue;
  const signature = liftSignature(e);
  if (signature[0] < 0.15) continue;
  // Cluster the release positions less densely near the apex so the
  // decelerating carrier doesn't draw a bright stationary plume.
  for (let i = 0; i < 17; i++) {
    const f = (i + 0.5) / 17;
    const phase = signature[1] * f * (0.48 + 0.52 * f);
    wakes.push({
      ...flightPoint(e, phase, signature),
      at: e.at - e.launch * (1 - phase),
      span: 0,
      air: true,
      strength: signature[0] * (1 - f * f),
      silver: e.pattern.silverTrace,
    });
  }
}
wakes.sort((a, b) => a.at - b.at);

export function createSmoke() {
  // RGB is the rapidly fading light of the source. Alpha is the lingering
  // density that scatters light from a subsequent burst.
  const data = new Uint8Array(width * height * 4);
  // Four soft depth layers centred around the orbit pivot. Render the
  // luminous clouds front to back; star visibility uses the continuous
  // world-space puffs, so stars never jump between coarse depth slices.
  const field = new Float32Array(4 * data.length);
  const transport = createTransport();
  const rays = new Float32Array(width * height);
  const dx = new Float32Array(width);
  const dy = new Float32Array(height);
  // Match JS double precision while reusing each horizontal projection.
  const xproj = new Float64Array(width);
  let pivot, fx, fy;
  function setup(camera) {
    pivot = Math.hypot(
      camera.position.x,
      camera.position.y - view.pivot,
      camera.position.z,
    );
    const x = camera.projectionMatrix.elements[0] * width * 0.5;
    const y = camera.projectionMatrix.elements[5] * height * 0.5;
    if (x === fx && y === fy) return;
    fx = x;
    fy = y;
    for (let i = 0; i < width; i++) dx[i] = (i + 0.5 - width / 2) / fx;
    for (let j = 0; j < height; j++) {
      dy[j] = (height / 2 - j - 0.5) / fy;
      for (let i = 0; i < width; i++) {
        rays[j * width + i] = 1 / Math.sqrt(1 + dx[i] * dx[i] + dy[j] * dy[j]);
      }
    }
  }
  const texture = new DataTexture(data, width, height);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.generateMipmaps = false;
  const center = new Vector3();

  // Gather live sources before depositing smoke. A slow-burning crown
  // can light newer smoke and simultaneous breaks do not depend on
  // the order of the tracks in the score.
  const lights = [];
  let lightCount = 0;
  function light(e, age) {
    const ground = e.pattern.ground;
    const curtain = e.name === "waterfall";
    if (curtain && e.variant === 0) return;
    const droop = hanging.has(e.name);
    const burn = ground ? 3.6 : Math.min(e.pattern.life, droop ? 6.8 : 3.9);
    if (age >= burn) return;
    const { x, y, z, r } = e;
    lights[lightCount] ??= {};
    const l = lights[lightCount];
    lightCount++;
    const [base, b] = e.inks;
    const glow = e.pattern.firelight?.(e, age);
    const a = glow?.ink ?? base;
    const gate = glow?.gain ?? 1;
    l.source = e;
    if (ground) {
      // A battery lights the air around its open spray. In particular
      // a dark lift must never produce a stripe of light on the rail.
      const offset = curtain ? 1.08 : e.name === "bouquet" ? 0.74 : 0.24;
      const t = Math.max(0, age - offset);
      const rise = 1 - Math.exp(-1.5 * t);
      const height = curtain ? 16 * unit : Math.min(19 * unit, 0.72 * r);
      l.x = x;
      l.z = z;
      l.y = curtain ? (19 - 5.6 * t) * unit : height * rise;
      l.range = ((11 + 6 * rise) * unit + 0.76 * r) ** 2;
      const strength =
        (curtain ? 0.61 : 0.31) *
        e.exposure *
        rise *
        clamp((offset + e.pattern.life + 0.32 - age) * 1.4) *
        clamp(2 * (3.6 - age));
      l.red = strength * (0.8 * a[0] + 0.2 * b[0]);
      l.green = strength * (0.8 * a[1] + 0.2 * b[1]);
      l.blue = strength * (0.8 * a[2] + 0.2 * b[2]);
      return;
    }
    const rim = 1 - Math.exp(-e.drag * age);
    const flash = Math.exp(-13 * age) * (e.name === "banrai" ? 0.22 : 1);
    const fade = clamp((burn - age) * 2.7);
    const halo =
      1.07 * rim * Math.exp(-(droop ? 0.64 : 0.89) * age) * gate * fade;
    const energy = e.exposure * clamp(r / (27 * unit)) * clamp(38 * age);
    l.x = x;
    l.y = y - (droop ? Math.min(0.64 * r, 2.7 * age * age) : 0);
    l.z = z;
    l.range = (r * (0.85 + 1.02 * rim) + 9 * unit) ** 2;
    // The brief hot flash is pale. After that the colour is dominated
    // by the burning stars, including late ignitions and colour changes.
    l.red =
      energy *
      (flash * (0.62 + 0.61 * base[0]) + halo * (0.85 * a[0] + 0.15 * b[0]));
    l.green =
      energy *
      (flash * (0.49 + 0.61 * base[1]) + halo * (0.85 * a[1] + 0.15 * b[1]));
    l.blue =
      energy *
      (flash * (0.37 + 0.61 * base[2]) + halo * (0.85 * a[2] + 0.15 * b[2]));
  }

  function puff(camera, x, y, z, r, mass, ink, glow, e) {
    if (mass <= 0) return;
    transport.add(x, y, z, r, mass, e);
    center.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
    const d = -center.z;
    if (d <= -r) return;
    // Filter narrow wisps before sampling the coarse volume. Preserve
    // their projected mass when the footprint falls below a texel.
    const variance = ((Math.max(0, d) * 0.94) / Math.min(fx, fy)) ** 2;
    const rFiltered = Math.sqrt(r * r + variance);
    mass *= (r * r) / (rFiltered * rFiltered);
    r = rFiltered;
    // Conservative tangent bounds, including when the eye enters a puff.
    // The actual footprint comes from each viewing ray, not a billboard.
    let left = 0,
      right = width - 1,
      top = 0,
      bottom = height - 1;
    const r2 = r * r;
    if (d > r) {
      const den = d * d - r2;
      const cx = width / 2 - 0.5 + (fx * center.x * d) / den;
      const cy = height / 2 - 0.5 - (fy * center.y * d) / den;
      const rx = (fx * r * Math.sqrt(den + center.x * center.x)) / den;
      const ry = (fy * r * Math.sqrt(den + center.y * center.y)) / den;
      left = Math.max(0, Math.ceil(cx - rx));
      right = Math.min(right, Math.floor(cx + rx));
      top = Math.max(0, Math.ceil(cy - ry));
      bottom = Math.min(bottom, Math.floor(cy + ry));
      if (left > right || top > bottom) return;
    }
    let red = glow * ink[0],
      green = glow * ink[1],
      blue = glow * ink[2];
    for (let n = 0; n < lightCount; n++) {
      const l = lights[n];
      const dist2 = (x - l.x) ** 2 + (y - l.y) ** 2 + (z - l.z) ** 2;
      if (dist2 >= l.range) continue;
      const direct =
        (l.source === e ? 0.71 : 2.18) * (1 - dist2 / l.range) ** 2;
      red += direct * l.red;
      green += direct * l.green;
      blue += direct * l.blue;
    }
    // Dense smoke scatters a little of every channel of its illuminant.
    const grey = 0.3 * red + 0.56 * green + 0.14 * blue;
    red += (grey - red) * 0.18;
    green += (grey - green) * 0.18;
    blue += (grey - blue) * 0.18;
    const outside = center.lengthSq() - r2;
    const slice = 3 * clamp(0.5 + (d - pivot) / 600);
    const layer = Math.min(2, Math.floor(slice));
    const blend = slice - layer;
    const stride = data.length;
    const base = layer * stride,
      cy = center.y;
    for (let i = left; i <= right; i++) xproj[i] = center.x * dx[i];
    for (let j = top; j <= bottom; j++) {
      const row = d + cy * dy[j];
      for (let i = left, k = j * width + left; i <= right; i++, k++) {
        const along = (row + xproj[i]) * rays[k];
        if (along <= 0 && outside >= 0) continue;
        const a = (along * along - outside) / r2;
        if (a <= 0) continue;
        const root = Math.sqrt(a);
        const f =
          mass * a * a * root * (outside >= 0 ? 1 : chord(along / (r * root)));
        const l = base + 4 * k;
        const back = f * blend,
          front = f - back;
        field[l] += front * red;
        field[l + 1] += front * green;
        field[l + 2] += front * blue;
        field[l + 3] += front;
        field[l + stride] += back * red;
        field[l + stride + 1] += back * green;
        field[l + stride + 2] += back * blue;
        field[l + stride + 3] += back;
      }
    }
  }

  function depositWake(w, age, camera) {
    const remaining = clamp((9 - age) / 3);
    const burn = Math.max(0, age - w.span);
    const plume =
      (1 - Math.exp(-5 * age)) * Math.exp(-0.25 * burn) * remaining * remaining;
    const wind =
      (0.53 + 0.0032 * w.y) * (age - 0.6 * (1 - Math.exp(-1.3 * age)));
    const rise = (w.air ? 2.1 : 3.5) * age;
    const radius = (w.air ? 5.6 : 4.8) + (w.air ? 2.25 : 3.3) * age;
    const thickness = w.strength * plume * (w.air ? 0.49 : 0.29);
    const glow = (w.air ? 0.31 : 0.13) * Math.exp(-4.1 * burn);
    puff(
      camera,
      w.x + wind,
      w.y + rise,
      w.z - 0.33 * wind,
      radius,
      thickness,
      w.silver ? silverLight : copperLight,
      glow,
      w,
    );
  }

  function deposit(e, age, camera) {
    const ground = e.pattern.ground;
    const goldCurtain = e.name === "waterfall" && e.variant === 0;
    const t = age - (goldCurtain ? 0.82 : ground ? 0.68 : 0.04);
    if (t <= 0) return;
    const { x, y, z, r } = e;
    const elapsed = 1 - Math.exp(-1.3 * t);
    const fade = clamp((lifetime - age) / 10);
    const mass =
      Math.min(1.15, e.exposure) *
      elapsed *
      fade *
      fade *
      Math.exp(-0.119 * t) *
      (ground ? 0.32 : Math.min(1.26, e.r / (28 * unit)));
    const light = e.pattern.firelight?.(e, age);
    const glow =
      (ground ? 0.38 : 0.76) * Math.exp(-0.81 * t) * (light?.gain ?? 1);
    const radius = (4 + 0.94 * t) * unit + elapsed * r * (ground ? 0.55 : 0.83);
    // Wind shear acts on suspended combustion products, not on the
    // ballistic stars. Warm plumes entrain more air with altitude.
    const wind = (0.53 + 0.0032 * y) * (t - elapsed * 0.65);
    const cx = x + wind;
    const cz = z - 0.33 * wind;
    const height = goldCurtain ? 21 - 6 * elapsed : ground ? 10 * elapsed : 0;
    const cy = y + unit * (height + 0.56 * t);
    const phase = e.key * 2.39996;
    // Uneven billows follow a widening shell. The same wind that carries
    // the fine carbon grains moves the cloud and shears its upper edge.
    // Separate pockets at secondary breaks. A long crown smokes along
    // its descending skirts, while the plume at its burst continues to rise.
    const droop = hanging.has(e.name);
    const cluster = clusters.has(e.name);
    const n = ground ? 1 : cluster ? 12 : droop ? 9 : 6;
    const descent = droop ? Math.min(r * 0.71, 2.4 * t * t) : 0;
    // Trailing shells shed smoke on the expanding rim too. Sample
    // clusters of stars at successively later release times. These move
    // with the wind once released, instead of falling with the star heads.
    if (!ground && e.pattern.trail >= 1.16 && !cluster && t < 9) {
      const ageFade = clamp((9 - t) / 3);
      for (let j = 0; j < 10; j++) {
        const release = (0.21 + 0.19 * (j % 4)) * Math.min(e.pattern.life, 3.6);
        const ageS = t - release;
        if (ageS <= 0) continue;
        const angle = phase + j * 2.39996;
        const rim =
          r *
          (1 - Math.exp(-e.drag * release)) *
          (0.79 + 0.15 * Math.cos(phase + j * 3.1));
        const side = 0.82 * Math.sin(angle * 2.37);
        const reach = rim * Math.sqrt(1 - side * side);
        const plume = (1 - Math.exp(-4.2 * ageS)) * ageFade * ageFade;
        const drop = droop ? 3.6 * release * release : 1.92 * release * release;
        puff(
          camera,
          x + reach * Math.cos(angle) + (wind * ageS) / t,
          y + reach * Math.sin(angle) - drop + 2.8 * ageS,
          z + rim * side - (0.33 * wind * ageS) / t,
          8 + r * 0.165 + 5.2 * ageS,
          mass * plume * (droop ? 0.42 : 0.29),
          e.inks[j % 2],
          0.38 * Math.exp(-1.65 * ageS) * (light?.gain ?? 1),
          e,
        );
      }
    }
    // As suspended soot mixes, replace the original separate clouds
    // continuously with a single broad, dim wisp of similar total mass.
    const mixed = ground ? 0 : clamp((t - 4.5) / 3.5);
    if (mixed > 0) {
      puff(
        camera,
        cx,
        cy - 0.5 * descent,
        cz,
        radius * 1.09,
        mass * mixed * 1.78,
        light?.ink ?? e.inks[0],
        glow,
        e,
      );
      if (mixed === 1) return;
    }
    for (let j = 0; j < n; j++) {
      const a = phase + j * 2.39996;
      const extent = ground
        ? 0
        : r * elapsed * (0.37 + 0.29 * Math.sin(phase + 3.56 * j));
      const edge = cluster && j > 1 ? 1.34 : 1;
      const dy = extent * Math.sin(a) * edge - descent * (j % 3) * 0.5;
      const small = cluster && j > 1;
      const billow = 0.86 + 0.14 * Math.cos(4.29 * j + phase);
      puff(
        camera,
        cx + extent * edge * Math.cos(a) + dy * t * 0.004,
        cy + dy,
        cz + extent * Math.sin(3 * a),
        radius * (ground ? 1 : billow * (small ? 0.63 : 1)),
        mass * (1 - mixed) * (ground ? 1 : small ? 0.37 : 3.15 / n),
        light?.ink ?? e.inks[!ground && j % 4 === 1 ? 1 : 0],
        glow,
        e,
      );
    }
  }

  function update(camera, time, firstLap) {
    setup(camera);
    transport.reset(camera);
    field.fill(0);
    lightCount = 0;
    const now = time % duration;
    // Upper bound, then walk only the active window across the loop seam.
    const lo = nextIndex(breaks, now);
    let start = lo;
    for (let i = lo - 1; ; i--) {
      if (firstLap && i < 0) break;
      const e = breaks[i < 0 ? i + breaks.length : i];
      const age = now - e.at + (i < 0 ? duration : 0);
      if (age >= lifetime) break;
      start = i;
      light(e, age);
    }
    for (let i = lo - 1; i >= start; i--) {
      const e = breaks[i < 0 ? i + breaks.length : i];
      deposit(e, now - e.at + (i < 0 ? duration : 0), camera);
    }
    for (let i = nextIndex(wakes, now) - 1; ; i--) {
      if (firstLap && i < 0) break;
      const w = wakes[i < 0 ? i + wakes.length : i];
      const age = now - w.at + (i < 0 ? duration : 0);
      if (age >= 9) break;
      depositWake(w, age, camera);
    }
    for (let i = 0; i < data.length; i += 4) {
      let red = 0,
        green = 0,
        blue = 0,
        column = 0,
        trans = 1;
      for (let k = i; k < field.length; k += data.length) {
        const density = field[k + 3];
        if (!density) continue;
        const depth = extinction * density;
        const through = Math.exp(-depth);
        const gain = (trans * (1 - through)) / depth;
        red += gain * field[k];
        green += gain * field[k + 1];
        blue += gain * field[k + 2];
        column += density;
        trans *= through;
      }
      data[i] = Math.round((255 * red) / (1 + red));
      data[i + 1] = Math.round((255 * green) / (1 + green));
      data[i + 2] = Math.round((255 * blue) / (1 + blue));
      data[i + 3] = Math.round((255 * column) / (1 + column));
    }
    texture.needsUpdate = true;
  }
  return {
    texture,
    update,
    apply: transport.apply,
    lights,
    get lightCount() {
      return lightCount;
    },
  };
}
