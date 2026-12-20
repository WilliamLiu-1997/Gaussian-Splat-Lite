import {
  TAU,
  UP,
  add,
  cross,
  dot,
  len,
  mix,
  mul,
  sat,
  side,
  unit,
} from "./geometry.js";

const { sin, cos, max, min, PI, floor, ceil } = Math;

export function growCrown(model, { leaders, radiusAt }) {
  const { rand, rnd, between, put, blade } = model;
  const shoots = [];
  // A shoot carries a terminal bud and staggered lateral buds. A lateral
  // inherits the tangent and available thickness at its own attachment.
  function shoot(start, axis, length, radius, level, hue) {
    // Low branches reach up and outward. At the top, extension shifts
    // sideways. Short internodes keep the tips from curling back.
    const low = sat((2.32 - start[1]) / 1.08),
      high = sat((start[1] - 4.64) * 0.84);
    const rise =
      axis[1] * (1 - 0.61 * high - 0.44 * low) + low * 0.375 - high * 0.17;
    axis = unit([axis[0], rise, axis[2]]);
    const sideAxis = side(axis),
      bend = rnd() * 0.068,
      weight = between(-0.023, 0.082);
    const steps = max(3, ceil(length / (level > 1 ? 0.039 : 0.034)));
    const nodes = [start],
      tint = between(0.215, 0.324),
      phase = rand() * TAU;
    const tip = radius * (level === 0 ? 0.28 : 0.59);
    const young = 1 - sat((radius - 0.0015) / 0.006);
    const width = (t) => mix(tip, radius, 1 - t);
    for (let j = 1; j <= steps; j++) {
      const t = j / steps,
        envelope = 4 * t * (1 - t);
      const offset =
        length *
        envelope *
        (bend + 0.019 * sin(t * 6.3 + phase) + 0.006 * sin(t * 14 - phase));
      const p = add(add(start, axis, length * t), sideAxis, offset);
      p[1] += length * envelope * (weight + 0.013 * sin(t * 9.6 + phase));
      const a = nodes[j - 1],
        d = add(p, a, -1),
        L = len(d),
        dir = unit(d);
      const w =
        width((j - 0.5) / steps) * (0.735 + 0.066 * sin(phase + j * 1.72));
      const v =
        tint *
        (1 +
          0.16 * sin(phase + 3 * t) +
          0.12 * rnd() +
          0.11 * t +
          0.12 * sin(j * 2.9 + phase));
      // Sun catches one edge of the reddish current-season growth.
      const lit = v * (1.08 + 0.26 * young);
      const widthAtNode = w * (1 - 0.24 * young * t);
      put(
        ...add(a, d, 0.5),
        L * 0.56,
        widthAtNode,
        widthAtNode,
        lit * (1 + 0.52 * young),
        lit * (0.72 + 0.052 * level),
        lit * (0.51 + 0.061 * level),
        0.98,
        ...dir,
      );
      // A broken line of sky-facing highlights gives the older wood relief.
      if (w > 0.0039 && rand() < 0.82) {
        const up = unit(add(UP, dir, -dir[1]));
        const b = add(add(a, d, 0.5), up, w * 0.84);
        put(
          ...b,
          L * 0.47,
          w * 0.39,
          w * 0.42,
          v * 1.67,
          v * 1.37,
          v * 1.16,
          0.91,
          ...dir,
        );
      }
      if (level === 1 && j > 1 && j % 3 === 1) {
        const bud = add(p, sideAxis, (j % 2 ? 1 : -1) * w * 0.93);
        put(
          ...bud,
          w * 1.34,
          w * 0.81,
          w * 0.73,
          lit * 1.61,
          lit * 0.69,
          lit * 0.41,
          0.98,
          ...dir,
        );
      }
      nodes.push(p);
    }
    if (level < 2) shoots.push([nodes, level, hue]);
    if (level === 0) return;
    const n = level === 3 ? 4 : 3;
    for (let j = 0; j < n; j++) {
      const k =
        j === 0
          ? steps
          : max(
              1,
              Math.round(steps * (1 - ((j + between(-0.26, 0.26)) / n) * 0.91)),
            );
      const tangent = unit(add(nodes[min(steps, k + 1)], nodes[k - 1], -1));
      const az = phase + j * 2.67 + rnd() * 0.33;
      const arm = [cos(az), between(-0.61, 0.38), sin(az)];
      // A side shoot cannot turn back through its own parent.
      const branch = add(arm, tangent, -dot(arm, tangent));
      const d = unit(
        add(tangent, unit(branch), j === 0 ? 0.23 : 1.27 + 0.44 * sin(az)),
      );
      const lateral = length * between(0.5, 0.72) * (j === 0 ? 1.11 : 1);
      shoot(
        nodes[k],
        d,
        lateral,
        width(k / steps) * (j === 0 ? 0.92 : between(0.48, 0.69)),
        level - 1,
        hue + rnd() * 0.08,
      );
    }
  }
  for (const [stem, idx, axis, hue] of leaders) {
    const path = stem[0];
    const interior =
      path[idx][1] < 3.6 && Math.hypot(path[idx][0], path[idx][2]) < 1.65;
    const length = between(0.62, 0.873),
      phase = TAU * rand();
    for (let j = 0; j < (interior ? 2 : 4); j++) {
      const k = max(1, idx - (j < 2 ? 0 : Math.round((j - 1) * between(3, 5))));
      const a = phase + j * 2.41 + rnd() * 0.41;
      const outward = [cos(a), between(-0.16, 0.69), sin(a)];
      const d = unit(
        add(mul(axis, j === 0 ? 1.34 : 0.71), outward, j === 0 ? 0.56 : 1),
      );
      const r = min(
        0.018,
        radiusAt(stem[2], stem[3], k / (path.length - 1), stem[5]) *
          (j === 0 ? 0.84 : 0.63),
      );
      shoot(
        path[k],
        d,
        length * between(0.72, 1.25) * (interior ? 0.54 : 1),
        r,
        interior ? 2 : 3,
        hue,
      );
    }
    if (!interior && rand() < 0.8) {
      const d = unit([
        axis[0] + rnd() * 0.64,
        between(-0.74, -0.08),
        axis[2] + rnd() * 0.64,
      ]);
      shoot(path[max(1, idx - 3)], d, between(0.51, 0.86), 0.009, 2, hue);
    }
  }
  const branchEnd = model.count;
  // Opposite leaves are paired along the curved shoot, each on a short petiole.
  for (const [path, level, hue] of shoots) {
    const offset = rand() * TAU,
      pairs = level ? 2 : 4 + (rand() < 0.34 ? 1 : 0);
    for (let i = 0; i < pairs; i++) {
      const f =
        (0.23 + (0.77 * (i + between(0.48, 0.99))) / pairs) * (path.length - 1);
      const j = floor(f),
        step = add(path[j + 1], path[j], -1),
        d = unit(step);
      const bud = add(path[j], step, f - j);
      for (let sign = 0; sign < 2; sign++) {
        const angle = offset + i * 1.57 + sign * PI + rnd() * 0.43;
        const dir = unit([
          cos(angle) + 0.45 * d[0],
          between(-1.05, 0.34) + d[1] * 0.31,
          sin(angle) + 0.45 * d[2],
        ]);
        const span = unit(cross(dir, [rnd() * 0.77, 1, rnd() * 0.8]));
        const size = between(0.047, 0.106),
          L = size * between(0.19, 0.36);
        const stalk = unit(add(dir, UP, 0.28));
        put(
          ...add(bud, stalk, L * 0.5),
          L * 0.51,
          0.00083,
          0.00083,
          0.438,
          0.181,
          0.079,
          0.965,
          ...stalk,
        );
        blade(add(bud, stalk, L), dir, span, size, hue);
      }
    }
  }
  return branchEnd;
}
