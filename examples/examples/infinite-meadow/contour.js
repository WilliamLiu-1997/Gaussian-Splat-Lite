import { smooth } from "./feather.js";

const { abs, atan2, cos, exp, floor, hypot, max, min, PI, sign, sin, sqrt } =
  Math;

export const white = [0.565, 0.565, 0.56],
  silver = [0.3, 0.312, 0.324],
  soot = [0.05, 0.046, 0.045];
const yellow = [0.6, 0.44, 0.13],
  orange = [0.2, 0.085, 0.025],
  dusk = [0.3, 0.275, 0.245],
  red = [0.5, 0.075, 0.04],
  pink = [0.55, 0.36, 0.33];
export const blend = (a, b, t) => a.map((c, i) => c + (b[i] - c) * t);

/**
 * Overlapping contour feathers: 0 at the free tip of the one on top, rising to
 * 1 where it comes out from under its neighbours.
 */
export function scale(a, b, size) {
  const row = floor(a / size);
  const cell = b / size + (row & 1) * 0.5;
  const across = cell - floor(cell) - 0.5;
  const depth = 1 - 1.7 * across * across - (a / size - row);
  return depth < 0 ? depth + 1 : depth;
}

// Z, centre height, half width, rise and drop from the bill to the tail.
const stations = [
  [-0.303, 0.01, 0.013, 0.013, 0.012],
  [-0.293, 0.012, 0.0215, 0.0205, 0.019],
  [-0.272, 0.016, 0.0325, 0.031, 0.031],
  [-0.24, 0.018, 0.0395, 0.037, 0.041],
  [-0.205, 0.015, 0.0425, 0.037, 0.049],
  [-0.165, 0.01, 0.052, 0.043, 0.062],
  [-0.115, 0.004, 0.068, 0.051, 0.078],
  [-0.055, 0, 0.079, 0.058, 0.085],
  [0.01, -0.002, 0.077, 0.057, 0.079],
  [0.075, -0.002, 0.066, 0.05, 0.065],
  [0.135, 0, 0.053, 0.04, 0.049],
  [0.185, 0.002, 0.043, 0.034, 0.036],
  [0.235, 0.003, 0.035, 0.0255, 0.026],
  [0.275, 0.003, 0.027, 0.0165, 0.017],
  [0.308, 0.002, 0.018, 0.007, 0.008],
];
const first = stations[0][0],
  last = stations.at(-1)[0];

function profile(z) {
  let i = z < stations[1][0] ? 0 : 1;
  while (i < stations.length - 2 && z > stations[i + 1][0]) i++;
  const a = stations[max(0, i - 1)],
    b = stations[i],
    c = stations[i + 1],
    d = stations[min(stations.length - 1, i + 2)];
  const h = c[0] - b[0],
    t = (z - b[0]) / h;
  const s = t * t,
    q = s * t;
  return b.map((v, k) => {
    const m0 = ((c[k] - a[k]) / (c[0] - a[0])) * h,
      m1 = ((d[k] - v) / (d[0] - b[0])) * h;
    return (
      (2 * q - 3 * s + 1) * v +
      (q - 2 * s + t) * m0 +
      (3 * s - 2 * q) * c[k] +
      (q - s) * m1
    );
  });
}

// Slow swells without a visible period, from -1 to 1.
const swell = (z, a) =>
  (sin(37 * z + 1.3 * sin(2 * a) + 0.6) +
    sin(71 * z - 2 * a + 2.1 * sin(a + 0.4)) +
    sin(113 * z + 3 * a + 1.9)) /
  3;

// A broad back above a keeled breast, in loose feathers that never lie quite
// even.
function skin(z, angle) {
  const [, y, w, up, down] = profile(z);
  const c = cos(angle),
    s = sin(angle);
  const trunk = smooth(-0.22, -0.12, z);
  const bend = 1 + trunk * (s > 0 ? -0.07 : 0.14);
  const loose = 1 + 0.045 * trunk * swell(z, angle);
  return [
    w * loose * sign(c) * abs(c) ** bend,
    y + sign(s) * abs(s) ** bend * (s > 0 ? up : down) * loose,
    z,
  ];
}

// The angle from the eye, on either side of the head.
const angleTo = (angle) => abs(atan2(sin(angle), abs(cos(angle))) - 0.24);

// White all over but for the grey saddle between the wings and a dusky brow.
function pattern(z, angle, ragged) {
  const drift = swell(z * 1.7 + 0.3, angle * 2);
  const up = sin(angle) + ragged * 0.16 + drift * 0.16;
  const at = z + ragged * 0.014 + drift * 0.012;
  const saddle =
    smooth(0.2, 0.42, up) *
    smooth(-0.142, -0.118, at) *
    smooth(0.15, 0.115, at);
  const socket = hypot(0.8 * (z + 0.2555), 0.04 * angleTo(angle));
  const dusky = 0.35 * smooth(0.016, 0.009, socket);
  return blend(blend(white, silver, saddle), dusk, dusky);
}

/** Head and body as one coat of short feathers, all lying towards the tail. */
export function layBody(rand, count, put) {
  const steps = 400;
  const area = [0];
  for (let i = 0; i < steps; i++) {
    const [, , w, up, down] = profile(
      first + ((i + 0.5) / steps) * (last - first),
    );
    const girth = (w + (up + down) / 2) * (1 + 2 * smooth(0.5, 0, i / steps));
    area.push(area[i] + girth);
  }
  let cell = 0;
  for (let i = 0; i < count; i++) {
    const target = ((i + 0.5) / count) * area[steps];
    while (area[cell + 1] < target) cell++;
    const part = (target - area[cell]) / (area[cell + 1] - area[cell]);
    const z = first + ((cell + part) / steps) * (last - first);
    const angle = 2 * PI * ((i * 0.6180339887) % 1) - PI / 2;
    const p = skin(z, angle);
    const front = skin(max(first, z - 0.004), angle),
      back = skin(min(last, z + 0.004), angle),
      turn = skin(z, angle + 0.04);
    const along = back.map((c, k) => c - front[k]);
    const round = turn.map((c, k) => c - p[k]);
    const normal = [
      round[1] * along[2] - round[2] * along[1],
      round[2] * along[0] - round[0] * along[2],
      round[0] * along[1] - round[1] * along[0],
    ];
    const n = hypot(...normal),
      l = hypot(...along);
    const nape = smooth(-0.14, -0.22, z);
    // Rows of feathers wander and break up.
    const stray = 0.012 * swell(z * 2.3, angle * 3 + 1);
    const depth = scale(
      z + stray,
      angle * 0.065 + stray + 0.004 * rand(),
      0.028 - 0.015 * nape,
    );
    // Feathers lift a little at their tips, and no two lie quite alike.
    const ruffle = 0.12 * (1 - depth) - 0.05 + (rand() - 0.5) * 0.14;
    const sway = (rand() - 0.5) * 0.18;
    const tilt = normal.map(
      (c, k) =>
        c / n + (along[k] / l) * ruffle + (round[k] / 0.003) * sway * 0.6,
    );
    const m = hypot(...tilt);
    // The wing roots shade the flanks.
    const flank =
      exp(-(((p[1] - 0.012) / 0.026) ** 2)) *
      smooth(-0.13, -0.08, z) *
      smooth(0.3, 0.12, z);
    const tone =
      (1.03 - 0.08 * depth * depth) *
      (0.91 + 0.18 * rand()) *
      (1 + 0.07 * swell(z * 1.3 + 0.1, angle + 2)) *
      (1 - 0.36 * flank * smooth(0.6, 0.1, sin(angle)));
    const fine = 1 - 0.4 * nape;
    // Faint winter streaks on the crown and neck.
    const streak = rand() < 0.2 ? 0.4 * nape * rand() : 0;
    put(
      p.map(
        (c, k) => c + (normal[k] / n) * 0.0024 * (1 - depth + rand() * 0.6),
      ),
      tilt.map((c) => c / m),
      along.map((c, k) => c / l + (round[k] / 0.003) * sway),
      (0.0074 + 0.003 * rand()) * fine,
      0.0025 * fine,
      blend(pattern(z, angle, rand() + rand() - 1), dusk, streak).map(
        (c) => c * tone,
      ),
      z,
    );
  }
}

export function layFace(put) {
  // A pale iris round a dark pupil, set under a slight brow.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 520; i++) {
      const y = 1 - i / 520,
        r = sqrt(1 - y * y),
        a = i * 2.399963;
      const n = [side * y, r * sin(a), r * cos(a)];
      const iris = smooth(0.44, 0.5, r) * smooth(0.86, 0.82, r);
      const ring = smooth(0.82, 0.88, r);
      const lit = smooth(0.2, 0.1, hypot(n[1] - 0.4, n[2] + 0.34));
      const eye = blend(
        blend([0.012, 0.01, 0.01], [0.62, 0.55, 0.32], iris),
        orange,
        ring,
      );
      put(
        [
          side * (0.035 + 0.0085 * y),
          0.0285 + 0.0088 * n[1],
          -0.2555 + 0.0088 * n[2],
        ],
        n,
        [0, n[2], -n[1]],
        0.0008,
        0.0008,
        blend(eye, [0.9, 0.9, 0.9], lit),
        -0.3,
      );
    }
  }
  // The strong hooked bill, with a red spot near the tip of the lower half.
  for (let i = 0; i < 2600; i++) {
    const t = (i + 0.5) / 2600,
      a = 2 * PI * ((i * 0.6180339887) % 1);
    const s = sin(a);
    const w = 0.0098 * (1 - t) ** 0.6 + 0.0009,
      h = 0.0125 * (1 - 0.34 * smooth(0, 0.5, t)) * sqrt(1 - t ** 4) + 0.0006;
    const sag = 0.002 * t + 0.0042 * smooth(0.72, 1, t) ** 2;
    const gonys =
      s < 0 ? 0.0016 * smooth(0.45, 0.68, t) * smooth(0.92, 0.7, t) : 0;
    const spot = s < -0.35 ? smooth(0.09, 0.04, abs(t - 0.7)) : 0;
    const seam = smooth(0.13, 0.05, abs(s + 0.12)) * smooth(0.9, 0.6, t);
    const n = [cos(a) / w, s / h, -8 - 160 * t ** 6];
    const m = hypot(...n);
    put(
      [w * cos(a), 0.0075 + (h + gonys) * s - sag, -0.297 - 0.07 * t],
      n.map((c) => c / m),
      [0, -0.1, -1],
      0.0017,
      0.0011,
      blend(yellow, red, spot).map((c) => c * (1 - 0.6 * seam)),
      -0.31,
    );
  }
}

/** Pink legs folded back under the tail, webs closed. */
export function layFeet(put) {
  for (const side of [-1, 1]) {
    for (let i = 0; i < 420; i++) {
      const t = (i + 0.5) / 420,
        a = 2 * PI * ((i * 0.6180339887) % 1);
      const web = smooth(0.5, 0.72, t) * smooth(1.04, 0.9, t);
      const w = 0.0042 + 0.011 * web,
        h = 0.0042 - 0.0014 * web;
      const n = [cos(a) / w, sin(a) / h, 0];
      const m = hypot(...n);
      put(
        [
          side * 0.021 + w * cos(a),
          -0.034 + 0.017 * t + h * sin(a),
          0.15 + 0.15 * t,
        ],
        n.map((c) => c / m),
        [0, 0.1, 1],
        0.0026,
        0.0016,
        pink,
        0.24,
      );
    }
  }
}
