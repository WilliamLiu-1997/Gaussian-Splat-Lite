import { reach } from "./reach.js";
import { closest, cover, scatter } from "./scatter.js";
import { across, createSplats, random } from "./splats.js";
import { noise } from "./terrain.js";

const { sin, cos, min, max, hypot, PI } = Math;
const sat = (x) => min(1, max(0, x));
const mix = (a, b, t) => a + (b - a) * t;

const lush = [0.139, 0.267, 0.179],
  olive = [0.311, 0.34, 0.184],
  straw = [0.52, 0.475, 0.312];

/** Ground and grass for the whole island, as ProceduralSplats input. */
export function growMeadow(view, { splats, motes }) {
  const { at } = view;
  const out = createSplats(splats - motes);
  const rand = random(7919),
    between = (a, b) => a + rand() * (b - a);

  cover(view, (u, v, step) => {
    const x = u + step * between(-0.3, 0.3),
      z = v + step * between(-0.3, 0.3);
    const dx = (at(x + step, z) - at(x - step, z)) / (2 * step),
      dz = (at(x, z + step) - at(x, z - step)) / (2 * step),
      n = 1 / hypot(dx, 1, dz);
    const normal = [-dx * n, n, -dz * n],
      tone = 0.92 + 0.22 * noise(x * 1.4, z * 1.4);
    out.put(
      x,
      at(x, z),
      z,
      0.01,
      step * 0.46,
      step * 0.46,
      0.125 * tone,
      0.21 * tone,
      0.105 * tone,
      reach.ground,
      normal,
      across(normal, 0),
    );
  });

  const plant = createBladePlanter(out, rand);
  scatter(view, out, rand, (x, z, d) => plant(x, at(x, z), z, d));
  return out.finish();
}

export function createBladePlanter(out, rand, bladeStretch = 1) {
  const between = (a, b) => a + rand() * (b - a);
  const scale = reach.scale / bladeStretch;
  return (x, y, z, d) => {
    const patch = noise(x * 0.17 + 40, z * 0.17),
      tuft = 0.54 * noise(x * 1.24, z * 1.1 + 9) + 0.46 * noise(x * 5, z * 4.5);
    const baseLength =
      (0.38 + 0.065 * patch + 0.096 * tuft) * between(0.63, 1.27);
    const length = baseLength * bladeStretch;
    const single = min(1, 12 / d),
      width = between(0.0026, 0.0054) * (d / closest) ** 0.78;
    const parts = min(
      out.remaining,
      rand() < (baseLength + 0.27) * single ? 2 : 1,
    );
    const turn = rand() * 2 * PI,
      lean = between(0.05, 0.56);
    const dx = lean * cos(turn) + 0.23 * noise(x * 1.3, z * 2) - 0.34,
      dz = lean * sin(turn) + 0.27 * noise(x * 2.4 + 13, z * 1.5),
      inv = 1 / hypot(dx, 1, dz);
    const axis = [dx * inv, inv, dz * inv],
      side = across(axis, rand() * PI);

    const dry = sat(
      0.52 +
        0.37 * noise(x * 0.086 + 3, z * 0.095 + 8) +
        0.3 * noise(x * 0.28 - z * 0.13, z * 0.35 + x * 0.14) +
        0.22 * tuft +
        between(-0.17, 0.17),
    );
    const sere = rand() < 0.032 * single ? 1 : dry ** 4 * 0.26,
      value = (1 + 0.24 * tuft) * (1 + 0.72 * single * (rand() - 0.5));
    const tint = (k) =>
      mix(mix(lush[k], olive[k], dry), straw[k], sere) * value;

    // Each segment carries the same axis and length, so it bends about
    // the same root even at the edge of a fast brush stroke.
    function segment(t, sx, sy, r, g, b) {
      const along = length * t;
      out.put(
        x + axis[0] * along,
        y + axis[1] * along,
        z + axis[2] * along,
        sx,
        sy,
        length,
        r,
        g,
        b,
        reach.base + scale * along,
        axis,
        side,
      );
    }

    for (let k = 0; k < parts; k++) {
      const mid = parts === 1 ? 0.58 : (k + 0.5) / parts;
      const shade = 0.51 + 0.62 * mid;
      segment(
        mid,
        (length * 0.327) / parts,
        width * (1.25 - 0.77 * mid),
        tint(0) * shade * (0.94 + 0.15 * mid),
        tint(1) * shade,
        tint(2) * shade,
      );
    }

    if (!out.remaining) return;
    const head = rand();
    if (head < 0.022 * single) {
      segment(1.035, 0.022, 0.0045, 0.45 * value, 0.414 * value, 0.23 * value);
    } else if (head > 0.997 - 0.004 * tuft) {
      const gold = rand() < 0.32;
      segment(1, 0.006, 0.011, 0.73, gold ? 0.6 : 0.73, gold ? 0.19 : 0.68);
    }
  };
}
