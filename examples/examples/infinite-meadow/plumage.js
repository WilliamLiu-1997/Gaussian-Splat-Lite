import { createSplats, random } from "../storm-meadow/splats.js";
import {
  blend,
  layBody,
  layFace,
  layFeet,
  scale,
  silver,
  soot,
  white,
} from "./contour.js";
import { layFeather, smooth } from "./feather.js";
import {
  arm,
  head,
  joints,
  lane,
  primaries,
  rectrices,
  rectrix,
  remex,
  remiges,
  secondaries,
  share,
  tail,
  torso,
} from "./skeleton.js";

const { abs, floor, hypot, max, min, PI, sin } = Math;

/** A herring gull, feather by feather, in the rest frames of its skeleton. */
export function plumage(count) {
  const out = createSplats(count);
  const rand = random(8107);

  // `at` is a frame number. Its fraction moves the Splat towards the next one.
  function put(at, sides, p, n, along, l, w, color) {
    const frame = floor(at);
    const lean = along[0] * n[0] + along[1] * n[1] + along[2] * n[2];
    let a = along.map((c, k) => c - n[k] * lean);
    const m = hypot(...a) || 1;
    a = a.map((c) => c / m);
    const across = [
      n[1] * a[2] - n[2] * a[1],
      n[2] * a[0] - n[0] * a[2],
      n[0] * a[1] - n[1] * a[0],
    ];
    const opacity = sides === 2 ? 1 : share.base + share.scale * (at - frame);
    out.put(
      frame * lane + p[0],
      p[1],
      p[2],
      l,
      w,
      0.0007,
      ...color,
      opacity,
      a,
      across,
    );
  }

  // Grey with a white hem. The outer primaries end in black, tipped with
  // white. Grey runs further out along the trailing vane as a pale tongue.
  function wingColor(i, u, v, length, wear) {
    const p = i - secondaries;
    if (p < 0) return blend(silver, white, smooth(0.73, 0.82, u + 0.7 * wear));
    const left = (1 - u) * length;
    if (p < 4) return blend(silver, white, smooth(0.05, 0.026, left));
    const black =
      [0.04, 0.085, 0.14, 0.2, 0.26, 0.33][p - 4] *
      (0.84 + 0.16 * smooth(-0.35, 0.15, v));
    const dark = smooth(black + 0.012, black - 0.008, left);
    const tongue = 0.22 * smooth(black + 0.05, black + 0.01, left);
    const hem = 0.6 * smooth(0.008, 0.003, left);
    const mirror =
      p < 8
        ? 0
        : p === 9
          ? smooth(0.021, 0.013, abs(left - 0.058))
          : 0.7 * smooth(0.013, 0.007, abs(left - 0.045));
    const base = blend(blend(silver, white, tongue), soot, dark);
    return blend(base, white, max(hem, mirror));
  }

  function flightFeathers(side) {
    for (const [i, length] of remiges.entries()) {
      const hand = max(0, i - secondaries + 1) / primaries;
      const hue = 0.93 + 0.14 * rand();
      const wear = 0.13 * (rand() - 0.5) * (rand() + 0.4);
      const sleeve = (hand ? 0.075 + 0.1 * length : 0.092) / length;
      layFeather(
        rand,
        {
          length: length * (1 + wear),
          width: (0.052 - 0.004 * hand) * (0.92 + 0.16 * rand()),
          // The longest ones narrow into separate fingers.
          taper: 0.34 * smooth(0.55, 1, hand),
          side,
          lead: hand ? 0.36 - 0.14 * hand : 0.42,
          point: 0.8 - 0.4 * hand,
          cut: hand ? 1.4 : 2.6,
          curve: 0.02 + 0.07 * hand,
          droop: 0.11 - 0.03 * hand,
          columns: 9,
        },
        (p, n, along, { length: l, width, u, v, tone, shaft }) => {
          // The next feather in lies on top and shades the trailing vane.
          const shade =
            (shaft ? 0.86 : 1 - 0.24 * smooth(-0.1, -0.8, v)) *
            (1 - 0.1 * smooth(sleeve + 0.12, sleeve, u));
          put(
            remex(side) + i,
            2,
            p,
            n,
            along,
            l,
            width,
            wingColor(i, u, v, length, wear).map((c) => c * tone * hue * shade),
          );
        },
      );
    }
  }

  // Greater coverts sheathe the base of every flight feather on both faces.
  function greaterCoverts(side, face) {
    for (const [i, length] of remiges.entries()) {
      const hand = max(0, i - secondaries + 1) / primaries;
      const hue = 0.9 + 0.18 * rand();
      const slant = 0.22 * (rand() - 0.5),
        slip = 0.012 * (rand() - 0.5);
      layFeather(
        rand,
        {
          length: (hand ? 0.075 + 0.1 * length : 0.092) * (0.84 + 0.3 * rand()),
          width: 0.042 - 0.012 * hand,
          side,
          lead: 0.46,
          point: 0.6,
          curve: 0.03,
          droop: 0.12,
          columns: 7,
          detail: 0.0062,
        },
        (p, n, along, { length: l, width, u, v, tone }) => {
          const shade =
            (1 - 0.2 * smooth(-0.1, -0.85, v)) * (1 - 0.3 * smooth(4, 0, i));
          const hem = 0.3 * smooth(0.9, 0.98, u);
          const color =
            face > 0 ? blend(silver, white, hem) : blend(white, silver, 0.12);
          put(
            remex(side) + i,
            1,
            [
              p[0] + slant * p[2] + slip,
              p[1] * 0.6 + face * (0.0085 - 0.0035 * u),
              p[2],
            ],
            n.map((c, k) => (k === 1 ? c * face : c)),
            along,
            l,
            width,
            color.map((c) => c * tone * hue * shade),
          );
        },
      );
    }
  }

  // The arm: a rounded leading edge clothed in rows of small coverts.
  function lesserCoverts(side, face, total) {
    const surface = (t, c) => {
      const s = t / (joints - 1);
      const front =
          (0.032 - 0.029 * s ** 2.2) * (0.35 + 0.65 * smooth(0, 0.16, s)),
        rear = 0.074 - 0.066 * s ** 1.6;
      const thick =
        (face > 0 ? 0.022 : 0.015) *
        (1 - 0.94 * s) *
        (0.6 + 0.4 * smooth(0, 0.16, s));
      const y =
        thick * sin(PI * min(1, c) ** 0.52) + 0.0085 * c * (1 - 0.4 * s);
      return [0, face * y, -front + (front + rear) * c];
    };
    for (let i = 0; i < total; i++) {
      const t = ((i + 0.5) / total) * (joints - 1);
      const c = ((i * 0.6180339887) % 1) ** 1.2;
      const p = surface(t, c),
        q = surface(t, min(1.02, c + 0.02)),
        o = surface(t, max(0, c - 0.02));
      const along = [0, q[1] - o[1], q[2] - o[2]];
      const m = hypot(...along);
      const s = t / (joints - 1);
      const stray = 0.006 * sin(61 * s + 9 * c) + 0.005 * sin(23 * s - 17 * c);
      const depth = scale(
        p[2] + 0.1 + stray,
        0.56 * s + stray + 0.003 * rand(),
        0.013 + 0.014 * c,
      );
      const lift = 0.13 * (1 - depth) - 0.05 + (rand() - 0.5) * 0.12;
      let n = [0, (face * along[2]) / m, (-face * along[1]) / m];
      n = n.map((k, axis) => k + (along[axis] / m) * lift);
      const l = hypot(...n);
      // White wraps round the leading edge from below.
      const edge = smooth(0.05, 0.015, c) * smooth(1, 0.7, s);
      const color =
        face > 0 ? blend(silver, white, edge) : blend(white, silver, 0.08);
      // The body shades the root of the wing.
      const tone =
        (1.05 - 0.14 * depth * depth) *
        (0.92 + 0.16 * rand()) *
        (1 - (face > 0 ? 0.08 : 0.3) * smooth(0.16, 0.02, s));
      put(
        min(arm(side) + t, arm(side) + joints - 1.001),
        1,
        [0, p[1] + face * 0.0022 * (1 - depth), p[2]],
        n.map((k) => k / l),
        [side * (0.25 * s + (rand() - 0.5) * 0.3), along[1] / m, along[2] / m],
        0.0058,
        0.0026,
        color.map((k) => k * tone),
      );
    }
  }

  // Scapulars and tertials spread from the back over the root of the wing.
  function scapulars(side) {
    const total = 22;
    for (let i = 0; i < total; i++) {
      const s = (i + rand()) / total,
        rear = i % 2;
      const out = 0.02 + 2.4 * s ** 1.4;
      const slant = 0.32 - 0.3 * s + 0.24 * (rand() - 0.5);
      const start = 0.01 + 0.04 * rear + 0.014 * rand(),
        lift = (0.022 - 0.006 * rear) * (1 - 0.35 * s) + 0.014 * (1 - s) ** 2;
      const hue = 0.9 + 0.18 * rand();
      layFeather(
        rand,
        {
          length:
            (0.085 + 0.035 * rear) * (1 - 0.35 * s) * (0.85 + 0.3 * rand()),
          width: 0.046,
          side,
          lead: 0.48,
          point: 0.5,
          droop: 0.9 - 0.6 * rear,
          columns: 7,
          detail: 0.0062,
        },
        (p, n, along, { length: l, width, u, v, tone }) => {
          const hem = 0.75 * rear * smooth(0.8, 0.96, u);
          const shade = 1 - 0.16 * smooth(-0.1, -0.85, v);
          put(
            arm(side) + out,
            1,
            [
              p[0] - side * (0.03 * (1 - s) + slant * p[2]),
              p[1] + lift,
              p[2] + start,
            ],
            n,
            along,
            l,
            width,
            blend(silver, white, hem).map((c) => c * tone * hue * shade),
          );
        },
      );
    }
  }

  function tailFeathers(side) {
    for (const [i, length] of rectrices.entries()) {
      layFeather(
        rand,
        {
          length: length * (0.93 + 0.1 * rand()),
          width: 0.052 + 0.012 * rand(),
          side,
          lead: 0.48 - 0.03 * i,
          point: 0.76 + 0.12 * rand(),
          cut: 2.6 + 1.6 * rand(),
          curve: -0.02,
          droop: 0.04,
          columns: 10,
        },
        (p, n, along, { length: l, width, u, v, tone, shaft }) => {
          // The body stands proud of the tail and shades its base.
          const shade =
            (shaft ? 0.93 : 1 - 0.12 * smooth(-0.1, -0.8, v)) *
            (1 - 0.42 * smooth(0.72, 0.3, u));
          put(
            rectrix + 2 * i + (side > 0 ? 1 : 0),
            2,
            p,
            n,
            along,
            l,
            width,
            white.map((c) => c * tone * shade),
          );
        },
      );
    }
  }

  for (const side of [-1, 1]) {
    flightFeathers(side);
    tailFeathers(side);
    scapulars(side);
    for (const face of [-1, 1]) {
      greaterCoverts(side, face);
      lesserCoverts(side, face, 4600);
    }
  }
  const coat = (p, n, along, l, w, color, z) => {
    const at =
      z < 0
        ? torso + (head - torso) * 0.999 * smooth(-0.13, -0.23, z)
        : torso - (torso - tail) * smooth(0.14, 0.26, z);
    put(at, 1, p, n, along, l, w, color);
  };
  layFace(coat);
  layFeet(coat);
  layBody(rand, out.remaining, coat);
  return out.finish();
}
