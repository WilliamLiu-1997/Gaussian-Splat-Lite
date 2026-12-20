import { growCrown } from "./crown.js";
import { noise, sat } from "./geometry.js";
import { growMeadow } from "./meadow.js";
import { createModel } from "./model.js";
import { growWood } from "./wood.js";

const { sin, cos, abs, max, min, floor } = Math;

export function grow({ bark, humus, litter }) {
  const seed = 3025;
  const model = createModel(seed);
  const { P, S, C, O, rand, rnd, between, put, blade } = model;
  const trunk = growWood(model, bark);
  const wood = model.count;
  model.seed = seed + 991;
  const branchEnd = growCrown(model, trunk);
  const ground = model.count;
  function foliage(i) {
    const k = i * 3,
      x = P[k],
      y = P[k + 1],
      z = P[k + 2];
    const light = 0.344 + 0.117 * noise(x * 1.38 + z * 0.7, y * 1.06);
    const outer = sat((y - 2.8) * 0.22 + 0.084 * (x * x + z * z) - 0.19);
    const beam = 0.301 + outer * 0.074 + 1.026 * light;
    const canopy =
      noise(x * 1.71 + z * 0.63, y * 1.64) + 0.31 * noise(z * 3.5, y * 3.35);
    const f = beam * (0.94 + 0.235 * canopy);
    const red = C[k] * f,
      g = C[k + 1] * f,
      b = C[k + 2];
    C[k] = red * 1.002 + 0.086 + 0.119 * light;
    C[k + 1] =
      g * (0.68 + 0.6 * light) + 0.082 * red + 0.039 + 0.15 * light * light;
    C[k + 2] = b * (0.32 + 0.49 * light) + 0.057 + 0.052 * red;
  }
  for (let i = 0; i < ground; i++) {
    if (i >= branchEnd && O[i] < 0.9) {
      foliage(i);
      continue;
    }
    const k = i * 3,
      x = P[k],
      y = P[k + 1],
      z = P[k + 2];
    const light = 0.344 + 0.117 * noise(x * 1.38 + z * 0.7, y * 1.06);
    const v =
      i < wood
        ? (0.605 + 0.716 * light) * (0.77 + 0.23 * sat(y * 1.6))
        : 0.664 + 0.53 * light;
    C[k] *= v + 0.084 * light;
    C[k + 1] *= v;
    C[k + 2] *= v + 0.074 - 0.183 * light;
  }

  const { litterStart, litterEnd } = growMeadow(model, humus, litter);
  const driftStart = model.count;
  model.seed = seed + 5193;
  // All lobes on a drifting leaf share an exact half-metre lattice anchor.
  for (let j = 0; j < 16; j++) {
    const x = Math.round(rnd() * 6.5) * 0.5,
      z = Math.round(rnd() * 4) * 0.5;
    const y = Math.round((between(2.7, 5.06) - 0.21 * abs(x)) * 2) * 0.5;
    const a = j * 2.4,
      k = model.count;
    blade(
      [x, y, z],
      [cos(a), sin(a), 0],
      [-sin(a), cos(a), 0],
      between(0.05, 0.085),
      between(0.47, 1),
      true,
    );
    for (let i = k; i < model.count; i++) {
      foliage(i);
      O[i] = 0.41;
    }
  }
  // Keep the daylight colour in shadow. Roll off highlights on sunlit foliage.
  function response(x) {
    const a = max(0, x - 0.018);
    return a < 0.67 ? a : 0.67 + (a - 0.67) / (1 + (a - 0.67) * 2.65);
  }
  for (let i = 0; i < model.count; i++) {
    const k = i * 3,
      x = P[k],
      z = P[k + 2];
    let r = C[k],
      g = C[k + 1],
      b = C[k + 2];
    if (i >= ground && i < driftStart) {
      const haze = sat((x * x + z * z - 79) / 920);
      const grass = O[i] < 0.375;
      const light = (0.378 + 0.072 * noise(0.72 * x, 0.68 * z)) * (1 - haze);
      const v = (0.714 + 0.776 * light) * (1 - 0.19 * haze);
      const straw = grass ? 0.145 * noise(0.78 * x, 0.76 * z) : 0;
      const falloff = haze * 0.78;
      r = r * v * (0.917 + 0.172 * light + straw) + 0.071 * falloff;
      g = g * v * (0.94 + 0.07 * light) + 0.106 * falloff;
      b =
        b * v * (1.09 - 0.232 * light) + 0.017 * (1 - light) + 0.071 * falloff;
      if (i >= litterStart && i < litterEnd) {
        r *= 1.12;
        g *= 1.11;
      }
    }
    const l = 0.24 * r + 0.67 * g + 0.09 * b;
    const satScale = 0.918 - 0.095 * sat((max(r, g, b) - min(r, g, b)) * 0.95);
    const cool = sat((0.32 - l) * 3.6);
    C[k] = response((l + satScale * (r - l)) * 1.052 + 0.013);
    C[k + 1] = response(
      (l + satScale * (g - l)) * 1.039 + 0.014 + 0.005 * cool,
    );
    C[k + 2] = response(
      (l + satScale * (b - l)) * 1.029 + 0.019 + 0.007 * cool,
    );
  }

  model.seed = seed + 9348;

  // Visibility and forward scattering are evaluated after the motes drift.
  for (let n = 0; n < 420; n++) {
    const x = between(-6, 6),
      z = between(-4.5, 7.9),
      y = between(0.23, 6.7);
    const s = between(0.0028, 0.0072);
    put(x, y, z, s, s, s, between(0.44, 0.93), rand(), rand(), 0.755);
  }
  const { barkExtra, extra } = refineWood(model, wood, branchEnd);
  return {
    blockers: trunk.blockers,
    centers: P,
    scales: S,
    colors: C,
    quaternions: model.Q,
    opacities: O,
    wood: wood + barkExtra,
    branchEnd: branchEnd + extra,
    ground: ground + extra,
  };
}

function refineWood({ P, S, C, Q, O, count, rand, rnd }, wood, branchEnd) {
  const maxCount = O.length;
  // Spend the exact remaining budget after all seeded scatter and dust.
  // Split elongated splats along their local X axis. Keep each pair in its
  // original material range and preserve the opacity tags used by the wind.
  const extra = maxCount - count;
  const shootsExtra = min(floor(extra / 3), floor((branchEnd - wood) / 3));
  const barkExtra = extra - shootsExtra;
  function refine(first, last, n, young) {
    if (!n) return;
    const candidates = new Uint32Array(last - first);
    let size = 0;
    for (let i = first; i < last; i++) {
      const eligible = young
        ? O[i] > 0.97 && S[3 * i] > S[3 * i + 1] * 2
        : O[i] < 0.915;
      if (eligible) candidates[size++] = i;
    }
    if (size < n) throw Error("Insufficient wood samples to refine");
    for (let j = 0; j < n; j++) {
      const i = candidates[floor(((j + rand()) * size) / n)];
      const a = i * 3,
        b = (last + j) * 3,
        q = i * 4;
      const x = Q[q],
        y = Q[q + 1],
        z = Q[q + 2],
        w = Q[q + 3];
      const offset = S[a] * 0.56;
      const dx = offset * (1 - 2 * (y * y + z * z)),
        dy = offset * 2 * (x * y + w * z),
        dz = offset * 2 * (x * z - w * y);
      P[b] = P[a] + dx;
      P[b + 1] = P[a + 1] + dy;
      P[b + 2] = P[a + 2] + dz;
      P[a] -= dx;
      P[a + 1] -= dy;
      P[a + 2] -= dz;
      S[b] = S[a] = S[a] * 0.68;
      const taper = young ? 0.058 : 0;
      const grain = young ? 0.047 : rnd() * 0.115;
      for (let k = 1; k < 3; k++) {
        S[b + k] = S[a + k] * (1 - taper);
        S[a + k] *= 1 + taper;
      }
      for (let k = 0; k < 3; k++) {
        C[b + k] = C[a + k] * (1 + grain);
        C[a + k] *= 1 - grain;
      }
      Q.copyWithin((last + j) * 4, q, q + 4);
      O[last + j] = O[i];
    }
  }
  // Make room in place, without allocating a second scene on mobile.
  for (const data of [P, S, C, Q, O]) {
    const stride = data.length / maxCount;
    data.copyWithin(
      (branchEnd + extra) * stride,
      branchEnd * stride,
      count * stride,
    );
    data.copyWithin(
      (wood + barkExtra) * stride,
      wood * stride,
      branchEnd * stride,
    );
  }
  refine(0, wood, barkExtra, false);
  refine(wood + barkExtra, branchEnd + barkExtra, shootsExtra, true);
  return { barkExtra, extra };
}
