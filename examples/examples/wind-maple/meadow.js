import {
  TAU,
  add,
  floorY,
  len,
  mix,
  mul,
  noise,
  sat,
  unit,
} from "./geometry.js";

const { sin, cos, sqrt, abs, max, min, floor, ceil } = Math;

export function growMeadow(model, humus, litter) {
  const { put, rand, rnd, between, blade, C, Q, baseSeed: seed } = model;
  function meadowLight(x, z) {
    return (
      0.84 +
      0.245 * noise(x * 0.24 + 15, z * 0.25) +
      0.147 * noise(x * 0.83, z * 0.78) +
      0.12 * noise(x * 2.31, z * 2.15)
    );
  }
  // Leave only ambient occlusion in the surface colour. The direct
  // component is sampled at the displaced position each frame.
  function diffuse(x, z) {
    return 0.716 + 0.042 * noise(x * 0.92 + 31, z * 0.98);
  }
  // Surface splats use their thin first axis for the terrain normal.
  function patch(x, y, z, size, depth, nx, ny, nz, r, g, b) {
    put(x, y, z, depth, size, size, r, g, b, 1, nx, ny, nz);
  }
  // Seed each layer separately to preserve the layout across edits.
  model.seed = -936051348;
  // Rough granite and islands of sphagnum at the base of the trunk.
  const stones = [
    [-1.4, 0.12, 0.55, 0.34],
    [-1.91, 0.26, 0.33, 0.21],
    [-1.18, 0.52, 0.25, 0.16],
    [1.52, -0.19, 0.36, 0.24],
    [1.94, -0.26, 0.21, 0.13],
    [-3.45, -0.45, 0.79, 0.51],
    [-2.89, -0.18, 0.34, 0.28],
    [3.62, 1.17, 0.61, 0.39],
    [3.18, 1.55, 0.31, 0.18],
    [0.56, 0.92, 0.19, 0.11],
  ];
  for (let j = 0; j < 288; j++) {
    const x = rnd() * 6,
      z = rnd() * 6;
    if (x * x + z * z < 1 || x * x + z * z > 34) continue;
    const r = 0.039 + 0.24 * rand() ** 3;
    stones.push([x, z, r, r * between(0.48, 0.93)]);
  }
  const stoneRng = model.seed;
  model.seed = seed + 883;
  for (let j = 0; j < 58; j++) {
    const a = rand() * TAU,
      r = between(7.6, 19.1);
    const x = r * cos(a),
      z = r * sin(a),
      s = between(0.15, 0.59);
    stones.push([x, z, s, s * between(0.37, 0.77)]);
  }
  model.seed = stoneRng;
  // Contact occlusion for the floor. Cache the stone
  // footprints once in the worker so small plants can avoid growing through them.
  const gridN = 1792,
    texels = 44;
  const occlusion = new Uint8Array(gridN * gridN);
  function contact(x, z) {
    const i = floor(gridN / 2 + x * texels),
      j = floor(gridN / 2 + z * texels);
    return i >= 0 && j >= 0 && i < gridN && j < gridN
      ? occlusion[j * gridN + i] / 255
      : 0;
  }
  for (const [x, z, r, h] of stones) {
    const R = ceil((r * 1.65 + h) * texels);
    const cx = Math.round(gridN / 2 + x * texels),
      cz = Math.round(gridN / 2 + z * texels);
    for (let j = max(0, cz - R); j < min(gridN, cz + R); j++) {
      for (let i = max(0, cx - R); i < min(gridN, cx + R); i++) {
        const dx = ((i + 0.5 - gridN / 2) / texels - x) / r,
          dz = ((j + 0.5 - gridN / 2) / texels - z) / r;
        const edge = sat((1.36 - sqrt(dx * dx + 1.41 * dz * dz)) * 1.72);

        const k = i + gridN * j;
        occlusion[k] = max(occlusion[k], edge * 255);
      }
    }
  }
  // Sample both scans in world space once. Each receiver is a thin splat
  // aligned to the local slope, including in the far hills.
  function texel(u, v) {
    return (
      3 * (floor((u - floor(u)) * 384) + 384 * floor((v - floor(v)) * 384))
    );
  }
  function earth() {
    let phase = 0;
    for (let radius = 0; radius < 26; ) {
      // Tight spacing resolves the forest floor around the roots. Ease back
      // to wider spacing outside the clearing without a visible ring.
      const u0 = sat((radius - 1.75) / 2.65);
      const spacing = 0.62 + 0.38 * u0 * u0 * (3 - 2 * u0);
      const gap =
        spacing *
        min(
          4.35,
          0.025 +
            0.0014 * radius +
            0.00056 * radius ** 2 +
            0.0048 * max(0, radius - 9) ** 2,
        );
      const n = max(1, Math.round((TAU * radius) / gap)),
        step = TAU / n;
      phase = (phase + 0.5 * step) % TAU;
      for (let i = 0; i < n; i++) {
        const a = phase + (i + 0.063 * rnd()) * step,
          r = radius ? radius + 0.049 * gap * rnd() : 0;
        const x = r * cos(a),
          z = r * sin(a),
          y = floorY(x, z);
        const h = gap * 0.49;
        const dx = (floorY(x + h, z) - floorY(x - h, z)) / (2 * h);
        const dz = (floorY(x, z + h) - floorY(x, z - h)) / (2 * h);
        const norm = sqrt(1 + dx * dx + dz * dz);
        const lit = diffuse(x, z),
          slope = sat(0.69 / norm);
        const sky = sat(
          0.5 +
            0.72 * noise(x * 0.32 + 2, z * 0.32) +
            0.17 * noise(x * 0.97, z * 0.97),
        );
        const ambient = lit * (0.42 + 0.58 * sky) * slope;
        const under =
          abs(x) < 6.5 && abs(z) < 6.5
            ? turf[
                floor(gridN / 2 + x * texels) +
                  gridN * floor(gridN / 2 + z * texels)
              ]
            : 0;
        const shade =
          (1 - 0.76 * contact(x, z)) *
          (1 - (0.31 * under) / 255) *
          (0.58 + 0.42 * sat((r - 0.18) * 1.4));
        const bank =
          noise(x * 0.46, z * 0.39) + 0.32 * noise(x * 1.97, z * 1.78);
        const fog = sat((r - 12 + 3.7 * noise(x * 0.09, z * 0.087)) / 57);
        const v = sqrt(
          (0.139 + 0.71 * ambient) *
            shade *
            (0.8 + 0.27 * sat((r - 2.83) / 2.1)),
        );
        const u = 0.29 * x - 0.12 * z + 0.16 * noise(x * 0.29, z * 0.29),
          w = 0.12 * x + 0.29 * z + 0.16 * noise(x * 0.27 + 31, z * 0.27);
        const f = sat(0.47 + bank * 1.35 + 0.2 * sat(r / 8));
        const j = texel(u, w),
          k = texel(u * 1.49 + w * 0.19, w * 1.49 + u * 0.19);
        // Suppress unresolvable scan detail before it produces broad stripes on distant slopes.
        const low = sat((gap - 0.039) * 4.2);
        const base = (0.396 + 0.128 * bank + 0.061 * noise(x * 2, z * 2)) * v;
        const red =
          (mix(litter[j], humus[k], f) * v * (0.93 + 0.12 * ambient)) / 255;
        const green =
          (mix(litter[j + 1], humus[k + 1], f) * v * (0.98 + 0.08 * bank)) /
          255;
        const blue =
          (mix(litter[j + 2], humus[k + 2], f) * v * (1.06 - 0.09 * ambient)) /
          255;
        const size = 0.218 * gap * sqrt(norm);
        put(
          x,
          y - 0.006,
          z,
          gap * 0.015,
          size,
          size,
          mix(mix(red, base * 0.97, low), 0.114, fog),
          mix(mix(green, base, low), 0.171, fog),
          mix(mix(blue, base * 0.69, low), 0.143, fog),
          0.63,
          -dx / norm,
          1 / norm,
          -dz / norm,
        );
      }
      radius += 0.853 * gap;
    }
  }

  // Keep a separate field so the grass shadow never suppresses the next blade.
  const turf = new Uint8Array(gridN * gridN);
  function tuftShade(x, z, l) {
    if (abs(x) > 6.4 || abs(z) > 6.4) return;
    const cx = floor(gridN / 2 + x * texels),
      cz = floor(gridN / 2 + z * texels);
    const n = min(9, ceil((0.043 + l * 0.54) * texels));
    for (let j = -n; j <= n; j++)
      for (let i = -n; i <= n; i++) {
        const k = cx + i + gridN * (cz + j);
        const f = sat(1 - (i * i + j * j) / (n * n));
        turf[k] = max(turf[k], f * f * 255);
      }
  }
  for (let id = 0; id < stones.length; id++) {
    const [x, z, r, h] = stones[id],
      y = floorY(x, z);
    const key = id < 5,
      detail = id < 10 || x * x + z * z < 7;
    const pitch =
      x * x + z * z > 52
        ? 0.057
        : key
          ? id === 0
            ? 0.0061
            : 0.0087
          : detail
            ? 0.0129
            : 0.0175;
    const N = ceil((6.22 * r * r) / (pitch * pitch)),
      lit = diffuse(x, z);
    // Intersect oblique fracture planes with a weathered ellipsoid.
    const cuts = [];
    for (let i = 0; i < 7; i++) {
      const a = i * 2.39996 + id * 1.75,
        tilt = between(0.12, 0.81),
        side = sqrt(1 - tilt * tilt);
      cuts.push([side * cos(a), tilt, side * sin(a), between(0.69, 0.926)]);
    }
    cuts.push([0.154, 0.94, 0.16, 0.805 + rnd() * 0.092]);
    for (let j = 0; j < N; j++) {
      const u = (j + 0.5) / N,
        v = sqrt(1 - u * u),
        a = 2.399963 * j;
      const nx = v * cos(a),
        nz = v * sin(a);
      let s = 1,
        face;
      for (const p of cuts) {
        const d = nx * p[0] + u * p[1] + nz * p[2];
        if (d * s > p[3]) {
          s = p[3] / d;
          face = p;
        }
      }
      const rough = noise(nx * 3.7 + id * 4.13, nz * 3.3 + u * 2.1);
      s += rough * 0.065 + noise(nx * 13 + u * 6, nz * 14 - id) * 0.019;
      let X = x + r * nx * s,
        Z = z + 0.84 * r * nz * s,
        Y = y + h * (u * s - (key ? 0.022 : 0.106));
      const groundY = floorY(X, Z);
      if (Y < groundY - pitch * 0.17) continue;
      const grain = noise(32 * X + 19 * Y, 31 * Z - 15 * Y);
      const plane = Y + 0.19 * X - 0.147 * Z + 0.019 * rough + 0.006 * grain;
      const band = noise(plane * 38, (X - Z) * 2);
      const vein = sat(
        1 - abs(noise(plane * 13 + id, (Z + X) * 1.4) + 0.058 * grain) * 16,
      );
      const split = sat(
        1 - abs(noise(X * 5 + Y * 3 + grain * 0.12, Z * 4 - Y * 3)) * 15,
      );
      const normal = unit([
        (face ? face[0] : nx) + 0.14 * grain,
        ((face ? face[1] : u) * r) / h + 0.105 * band,
        (face ? face[2] : nz) / 0.84 + rough * 0.19,
      ]);
      const [ax, ay, az] = normal;
      const crown =
        noise(X * 7 - Y * 4, Z * 8 + Y * 6) +
        0.48 * noise(23 * X, 23 * Z + Y * 17) +
        0.26 * grain;
      const moss = sat(
        (u + 0.46 * crown + 0.12 * ay - (key ? 0.83 : 1.02)) * 6.1,
      );
      const lichen = sat((grain + 0.55 * crown - 0.61) * 4);
      const flake = between(-1, 1);
      const relief =
        0.0044 * grain +
        0.003 * band +
        0.002 * flake -
        0.009 * split +
        0.013 * moss;
      X += ax * relief;
      Z += az * relief;
      Y += ay * relief;
      const ambient =
        (0.31 + 0.69 * sat((Y - groundY) / (h * 0.59))) *
        (0.46 + 0.27 * ay + 0.315 * (0.44 + 0.7 * lit));
      const shade = ambient * (1 - 0.68 * split);
      const stone =
        (0.316 +
          0.062 * band +
          0.064 * grain +
          0.097 * flake +
          0.166 * vein +
          0.12 * lichen) *
        shade;
      const green =
        (0.202 + 0.061 * flake + 0.067 * crown + 0.053 * grain) * ambient;
      patch(
        X,
        Y,
        Z,
        pitch * 0.657,
        pitch * 0.182,
        ax,
        ay,
        az,
        mix(stone * 1.035, green * 0.745, moss),
        mix(stone + 0.016 * lichen, green, moss),
        mix(stone * 0.966, green * 0.355, moss),
      );
      // A dusting of exposed quartz and dark grains along the closest faces.
      if (key && moss < 0.55 && (flake > 0.91 || flake < -0.83)) {
        const fleck = stone * (flake > 0 ? 1.22 : 0.48);
        patch(
          X + ax * 0.002,
          Y + ay * 0.002,
          Z + az * 0.002,
          pitch * 0.28,
          pitch * 0.13,
          ax,
          ay,
          az,
          fleck * 1.04,
          fleck,
          fleck * 0.945,
        );
      }
      // Short upright moss shoots pick up the light along the broken edges.
      if (detail && moss > 0.46 && rand() < 0.65) {
        const length = between(0.003, 0.011),
          w = between(0.0014, 0.0029);
        const tip = unit([ax + 0.27 * rnd(), ay + 0.37, az + 0.29 * rnd()]);
        const m = green * between(1.07, 1.65);
        put(
          X + ax * length,
          Y + ay * length,
          Z + az * length,
          length * 0.57,
          w,
          w,
          m * 0.865,
          m,
          m * 0.343,
          0.982,
          ...tip,
        );
      }
    }
  }
  // Grass bends along a quadratic centreline. Split the taller foreground
  // blades into progressively finer segments and leave short distant blades whole.
  function stroke(a, b, w, red, green, blue, root = a) {
    const rx = root[0],
      rz = root[2];
    const patch = sat(
      0.46 +
        0.78 * noise(rx * 0.74, rz * 0.79) +
        0.35 * noise(rx * 2.05, rz * 1.73),
    );
    const length = 0.54 + 0.45 * patch + 0.13 * sat((rx * rx + rz * rz) / 19);
    const v = add(b, a, -1),
      l = len(v);
    if (l < 0.0001) return;
    const x = (a[0] + b[0]) * 0.5,
      y = (a[1] + b[1]) * 0.5;
    // Store XY lever arms in opacity and the redundant transverse scale.
    // The modifier restores the display values before projection.
    const dx = length * (x - rx),
      dy = length * (y - root[1]);
    const tag = min(0.35, max(0.062, 0.21 + 0.53 * dx));
    const dz = length * ((a[2] + b[2]) * 0.5 - rz);
    const k = 4 * model.count;
    put(
      rx + dx,
      root[1] + dy,
      rz + dz,
      l * length * 0.35,
      w,
      0.001 + 0.04 * dy,
      red,
      green,
      blue,
      tag,
      ...mul(v, 1 / l),
    );
    // put() uses the shortest rotation from +X, so its quaternion X
    // component is always zero. Carry the third lever arm in that space
    // and keep the stored quaternion unit length through GSL packing.
    const u = max(-0.96, min(0.96, dz * 2)),
      norm = sqrt(1 - u * u);
    Q[k] = u;
    Q[k + 1] *= norm;
    Q[k + 2] *= norm;
    Q[k + 3] *= norm;
  }
  model.seed = seed + 4471;
  for (let i = 0; i < 5300; i++) {
    const angle = rand() * TAU,
      r = between(0.59, 7.69),
      x = r * cos(angle),
      z = r * sin(angle);
    const area = noise(x * 1.58, z * 1.31) + 0.58 * noise(x * 4.55, z * 4.55);
    if (
      area < -0.39 ||
      contact(x, z) > 0.85 ||
      (abs(x) < 1.16 && z > 0 && rand() < 0.73)
    )
      continue;
    const y = floorY(x, z);
    const close = r < 3.55,
      near = r < 2.46 && z > -0.99;
    const l =
      between(0.042, 0.169) * (0.81 + 0.42 * area) * (z < -0.5 ? 1.23 : 1);
    const lit = diffuse(x, z);
    const brightness = (0.53 + 0.51 * lit) * between(0.64, 1.13);
    tuftShade(x, z, l);
    const straw = rand() ** 4;
    const spread = between(0.042, 0.105),
      lean = 0.24 * noise(x * 2, z * 2);
    const n = near ? 23 : close ? 18 : 14;
    for (let j = 0; j < n; j++) {
      const a = rand() * TAU,
        b = rand(),
        h = l * between(0.44, 1.2);
      const ca = cos(a),
        sa = sin(a);
      const dx = x + spread * b * ca,
        dz = z + spread * b * sa;
      const rootY = floorY(dx, dz) + 0.011;
      const shade = contact(dx, dz);
      if (shade > 0.89) continue;
      const f =
        brightness *
        between(0.225, 0.486) *
        (1 + 0.23 * ca) *
        (1 - 0.51 * shade);
      const width = between(0.0024, 0.0046);
      const dry = sat(straw + 0.18 * rnd() + 0.075),
        hue = rnd() * 0.09;
      const parts = near && h > 0.098 ? 3 : close && h > 0.057 ? 2 : 1;
      const bow = b * between(0.43, 1.04);
      const root = [dx, rootY, dz];
      let p = root;
      for (let k = 1; k <= parts; k++) {
        const t = k / parts,
          side = h * (b * 0.21 * t + bow * t * t);
        const end = [
          dx + side * ca + h * t * lean,
          rootY + h * t * (1 - 0.59 * bow * t),
          dz + side * sa,
        ];
        const tip = parts === 1 ? 0.65 : t;
        const v = f * (0.34 + tip * 0.91);
        stroke(
          p,
          end,
          width * (parts === 1 ? 0.94 : 1.37 - 0.82 * tip),
          v * (0.71 + 0.42 * dry + hue + 0.165 * tip),
          v * (1 - 0.036 * dry),
          v * (0.365 + 0.28 * dry + 0.095 * tip),
          root,
        );
        p = end;
      }
    }
    // Fine stems with paired seed husks on a few tall tufts.
    if (close && l > 0.11 && rand() < 0.17) {
      const tip = [x + 0.38 * l, y + 1.62 * l, z + lean * l];
      const v = 0.314 + 0.21 * lit;
      const root = [x, y + 0.02, z];
      stroke(root, tip, 0.0014, v * 0.76, v * 0.74, v * 0.34);
      for (let k = 0; k < 7; k++) {
        const side = k % 2 ? 1 : -1;
        const p = add(tip, [0.23, 1, lean], k * 0.007);
        stroke(
          p,
          add(p, [side * 0.49 + 0.25, 1, 0.26 * side], 0.016),
          0.0019,
          v * 1.29,
          v * 1.05,
          v * 0.53,
          root,
        );
      }
    }
  }
  const litterStart = model.count;
  for (let i = 0; i < 27800; i++) {
    const x = rnd() * 6,
      z = rnd() * 6;
    if (x * x + z * z > 33 || noise(x * 1.51, z * 1.38) + rand() * 0.69 < 0.215)
      continue;
    if (contact(x, z) > 0.85) continue;
    const y = floorY(x, z) + 0.032 + rand() * 0.043,
      a = rand() * TAU;
    const j = model.count;
    blade(
      [x, y, z],
      [cos(a), 0, sin(a)],
      [-sin(a), 0, cos(a)],
      between(0.037, 0.094),
      rand(),
      true,
    );
    const light = (0.381 + diffuse(x, z) * 0.751) * between(0.415, 1.13);
    for (let k = j * 3; k < model.count * 3; k += 3) {
      C[k] *= light * 0.94;
      C[k + 1] = (0.119 + C[k + 1]) * light;
      C[k + 2] = (0.053 + C[k + 2]) * light;
    }
  }
  const litterEnd = model.count;
  model.seed = -717008988;
  // Scattered leaf litter, small shale chips and backlit groundcover.
  for (let i = 0; i < 56000; i++) {
    const a = TAU * rand(),
      r = between(0.31, 6.55),
      x = cos(a) * r,
      z = sin(a) * r;
    if (contact(x, z) > 0.86) continue;
    const y = floorY(x, z),
      ambient = diffuse(x, z);
    const drift = noise(x * 1.5, z * 1.5) + 0.6 * noise(x * 4.6, z * 5.3);
    const s = between(0.004, 0.013),
      angle = TAU * rand(),
      v = between(0.114, 0.49) * (0.46 + 0.67 * ambient);
    const dry = drift > -0.23 && rand() < 0.76;
    const dir = unit([cos(angle), rnd() * 0.35, sin(angle)]);
    put(
      x,
      y + 0.032 + rand() * 0.009,
      z,
      s * 1.29,
      s * 0.43,
      s * 0.51,
      v * (dry ? 1.32 : 1),
      v * (dry ? 0.81 : 1),
      v * (dry ? 0.38 : 0.89),
      1,
      ...dir,
    );
  }
  // Outer meadow. Use a separate seed and sample the taller, more widely
  // spaced tufts by radius. Thin blades merge into fans beyond the clearing.
  model.seed = seed + 837;
  for (let i = 0; i < 11600; i++) {
    const a = TAU * rand(),
      r = 5.15 + 20.4 * rand() ** 1.18,
      x = cos(a) * r,
      z = sin(a) * r;
    const grove = noise(x * 0.38, z * 0.4) + 0.55 * noise(x * 1.61, z * 1.41);
    if (
      contact(x, z) > 0.78 ||
      grove < -0.48 ||
      (r < 7.65 && rand() > (r - 5.15) * 0.4)
    )
      continue;
    const wide = sat((r - 6) / 13),
      h = between(0.11, 0.288) * (1 + 0.4 * grove + 0.42 * wide);
    const gold = sat(0.37 + 0.42 * noise(z * 0.71, x * 0.77) + 0.32 * rnd());
    const light = meadowLight(x, z) * between(0.64, 1.31);
    const n = ceil(7 - 3 * wide);
    const spread = 0.121 + wide * 0.18;
    for (let k = 0; k < n; k++) {
      const angle = rand() * TAU,
        dx = cos(angle),
        dz = sin(angle);
      const f = between(0.12, 1),
        length = h * between(0.4, 1.18);
      const X = x + dx * f * spread,
        Z = z + dz * f * spread,
        Y = floorY(X, Z) + 0.005;
      const width = between(0.0032, 0.0068) * (1 + 0.94 * wide);
      const v = light * between(0.26, 0.46);
      stroke(
        [X, Y, Z],
        [
          X + dx * f * length * 0.66,
          Y + length * (1 - 0.35 * f),
          Z + dz * f * length * 0.66,
        ],
        width,
        v * (0.8 + 0.53 * gold),
        v,
        v * (0.36 + 0.16 * gold),
      );
    }
  }
  // Fill the spaces between tussocks with short, overlapping fans.
  // Retain individual root pivots so the ground stays fixed during gusts.
  model.seed = seed + 2347;
  for (let i = 0; i < 43300; i++) {
    const a = TAU * rand(),
      r = 0.58 + rand() ** 0.864 * 13.55;
    const x = cos(a) * r,
      z = sin(a) * r;
    const clump = noise(x * 1.06, z * 1.17) + 0.48 * noise(x * 3.21, z * 3.45);
    if (contact(x, z) > 0.68 || clump < -0.79 || (r < 1.44 && rand() < 0.37))
      continue;
    const far = sat((r - 3) / 10),
      dry = rand() ** 4;
    const length = between(0.066, 0.185) * (1 + 0.36 * clump + 0.48 * far);
    const v =
      between(0.165, 0.39) *
      (0.68 + 0.39 * diffuse(x, z)) *
      (0.9 + 0.22 * clump);
    const lean = 0.21 * noise(x * 1.4, z * 1.4);
    const n = floor(between(5, 10) - 1.7 * far);
    tuftShade(x, z, length * 0.68);
    for (let j = 0; j < n; j++) {
      const b = rand() * TAU,
        ca = cos(b),
        sa = sin(b),
        spread = rand();
      const X = x + 0.084 * ca * spread,
        Z = z + 0.084 * sa * spread;
      const Y = floorY(X, Z) + 0.009,
        h = length * between(0.53, 1.28);
      const c = v * between(0.66, 1.38) * (1 + 0.16 * ca);
      const width = between(0.0021, 0.0038) * (1 + 1.6 * far);
      stroke(
        [X, Y, Z],
        [
          X + h * (lean + ca * spread * 0.81),
          Y + h * (1 - 0.48 * spread),
          Z + h * sa * spread * 0.81,
        ],
        width,
        c * (0.77 + 0.48 * dry + 0.13 * spread),
        c,
        c * (0.37 + 0.22 * dry),
      );
    }
  }
  // Broken trails of dry leaves echo the red carpet at the trunk.
  for (let i = 0; i < 22900; i++) {
    const a = TAU * rand(),
      r = 5.88 + rand() ** 1.43 * 14.9;
    const x = cos(a) * r,
      z = sin(a) * r;
    const bank = noise(x * 0.66, z * 0.63) + 0.58 * noise(x * 2, z * 2);
    if (bank + 0.48 * rand() < 0.06 || contact(x, z) > 0.78) continue;
    const v = meadowLight(x, z) * between(0.21, 0.68),
      t = rand(),
      s = between(0.011, 0.034) * (1 + 0.043 * (r - 5));
    const red = rand() < 0.66 - 0.035 * (r - 6);
    const dir = unit([rnd(), rnd() * 0.2, rnd()]);
    put(
      x,
      floorY(x, z) + 0.041 + rand() * 0.018,
      z,
      s,
      s * 0.27,
      s * 0.49,
      v * (red ? 0.91 : 0.87),
      v * (red ? 0.28 + 0.33 * t : 0.65 + 0.28 * t),
      v * (0.11 + 0.24 * t),
      1,
      ...dir,
    );
  }
  // Meadow grass, peat banks and scattered stones past the tree's drip line.
  model.seed = seed + 7910;
  for (let i = 0; i < 16300; i++) {
    const a = TAU * rand(),
      r = 3.16 + rand() ** 1.67 * 23;
    const x = r * cos(a),
      z = r * sin(a);
    const mass = noise(x * 0.45, z * 0.43) + 0.37 * noise(x * 1.77, z * 1.77);
    if (mass < -0.46 || contact(x, z) > 0.66) continue;
    const far = sat((r - 7) / 26),
      l = between(0.08, 0.22) * (1 + 0.44 * mass + 1.73 * far);
    const v =
      between(0.14, 0.39) *
      (0.82 + 0.23 * mass) *
      (0.68 + 0.35 * diffuse(x, z));
    const straw = rand() ** 3;
    const n = ceil(5 - 2 * far);
    for (let j = 0; j < n; j++) {
      const phi = rand() * TAU,
        p = cos(phi),
        b = sin(phi),
        f = rand();
      const X = x + 0.13 * p * f,
        Z = z + 0.13 * b * f;
      const h = l * between(0.42, 1.21),
        w = between(0.002, 0.0048) * (1 + 5 * far);
      const Y = floorY(X, Z);
      const g = v * between(0.62, 1.21);
      stroke(
        [X, Y, Z],
        [X + p * h * f * 0.64, Y + h * (1 - 0.5 * f), Z + b * h * f * 0.64],
        w,
        g * (0.83 + 0.51 * straw),
        g,
        g * (0.43 + 0.19 * straw),
      );
    }
  }
  model.seed = seed + 3453;
  earth();
  return { litterStart, litterEnd };
}
