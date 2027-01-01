import { sweep } from "../fireworks/salvo.js";
import { curtainDuration } from "../fireworks/waterfall.js";
import { stageWidth, unit } from "../show/metres.js";

const width = stageWidth / 6;
const fract = (x) => x - Math.floor(x);
const sides = [-1, 1];

// World-space equivalents of the base offsets in fireworks/*.js. Group
// coincident jets into one illumination window, excluding individual sparks.
export function groundPorts(e, spacing) {
  const { x, z, r, variant: v, key, name } = e;
  const station = Math.round(x / (width * 0.978) + 2.5);
  const axis = station - 2.5,
    edge = Math.abs(axis),
    odd = station % 2;
  const ports = [];
  function put(px, delay = 0, span = 0, pz = z) {
    const p = ports.find((p) => p.x === px && p.z === pz);
    if (!p) return ports.push({ x: px, z: pz, delay, span });
    const end = Math.max(p.delay + p.span, delay + span);
    p.delay = Math.min(p.delay, delay);
    p.span = end - p.delay;
  }
  switch (name) {
    case "fan":
      for (let jet = 0; jet < 11; jet++) {
        const column = jet - 5;
        const fuse = 0.027 * fract(0.56984 * jet + 0.113 * key);
        const delay = [
          jet * 0.091,
          Math.abs(column) * 0.215,
          (5 - Math.abs(column)) * 0.19,
          (0.28 * jet) / 11,
        ][v];
        put(
          x + (x < 0 ? column : -column) * spacing,
          delay + fuse,
          v === 3 ? 0.48 : 0.04,
        );
      }
      break;
    case "mine":
      put(x, 0, [1.6, 1.54, 1.52, 1.1][v]);
      break;
    case "karakusa":
      put(
        x,
        [0.22 * (edge - 0.5), 0.07 * edge, 0, 0.127 * station][v],
        [0.72, 0.9, 0.9, 0.55][v],
      );
      break;
    case "salvo":
      put(
        x,
        [
          0.39 * odd,
          0.16 * (edge - 0.5),
          0.22 * (2.5 - edge),
          sweep.step * station,
        ][v],
        [
          1.41 - 0.38 * odd,
          1.134,
          1.07,
          sweep.turn + sweep.step * (5 - 2 * station) + 3 * sweep.rank,
        ][v],
      );
      break;
    case "bouquet":
      put(
        x,
        [
          0.18 * (edge - 0.5),
          0.14 * station,
          0.23 * (2.5 - edge),
          0.18 * (edge - 0.5),
        ][v],
        [0.31, 0.35, 0.38, 0.74][v],
      );
      break;
    case "pillar":
      put(
        x,
        [0.074 * station, 0.45, 0.18 * edge, 0.18 * (2.5 - edge)][v],
        [0.65, 0.37, 0.41, 0.649][v],
      );
      break;
    case "skipper":
      put(
        x,
        [0.19 * (2.5 - edge), 0.047 * station, 0.2 * (edge - 0.5), 0][v],
        [0.492, 0.66, 0.34, 0.24][v],
      );
      break;
    case "fountain":
      if (v === 3)
        for (const side of sides)
          put(x + side * width * 0.174, side > 0 ? 0.32 : 0, 1.72);
      else put(x, 0, [2.06, 2.06, 1.99][v]);
      break;
    case "wheel":
      if (v === 3)
        for (const side of sides)
          put(
            x + side * 0.5 * Math.min(width * 0.49, r * 0.62),
            side > 0 ? 0.12 : 0,
            2.16,
          );
      else put(x, 0, 2.16);
      break;
    case "crossfire":
      if (v === 1)
        for (const side of sides)
          put(
            x - side * r * 0.26,
            side > 0 ? 0.039 : 0,
            side > 0 ? 0.235 : 0.313,
          );
      else put(x, 0, [1.16, 0, 1.62, 1.28][v]);
      break;
    case "roman":
      for (const i of [-1, 0, 1]) {
        put(
          x + i * 0.145 * Math.min(28 * unit, width),
          [
            0.061 * station + 0.084 * (i + 1),
            0.135 * edge,
            0.11 * (2.5 - edge) + 0.19 * Math.abs(i),
            0.16 * (1 + Math.sign(axis)) + 0.08 * (i + 1),
          ][v],
          [1.6, 1.45, 1.55, 1.5][v],
        );
      }
      break;
    case "goldPlume":
      for (let i = 0; i < 12; i++) {
        const layer = i % 2,
          side = [1 - 2 * odd, 1 - 2 * layer, 1 - 2 * layer, -Math.sign(axis)][
            v
          ];
        put(
          x - side * width * (v === 3 ? 0.28 : 0.49),
          [
            0.096 * station + 0.049 * i,
            0.28 * layer + 0.036 * i + 0.13 * edge,
            0.078 * i,
            0.26 * (2.5 - edge) + 0.043 * i,
          ][v] +
            0.041 * fract(0.113 * key + 0.56984 * i),
        );
      }
      break;
    case "arch":
      for (let i = 0; i < 16; i++) {
        const q = (i + 0.5) / 16 - 0.5,
          fan = ((i % 8) - 3.5) / 3.5;
        const bank =
          axis +
          [0.48 * (Math.floor(i / 8) - 0.5) + 0.029 * fan, 0.1 * q, q, q][v];
        const reach = Math.abs(bank) / 3;
        put(
          bank * width,
          [
            0.54 * reach + 0.081 * Math.abs(fan),
            0.71 * Math.abs(q),
            0.83 * (1 - (i % 2)),
            1.31 * (1 - reach),
          ][v] +
            0.049 * fract(0.754878 * i + 0.031 * key),
        );
      }
      break;
    case "lattice":
      for (let i = 0; i < 6; i++) {
        const q = (i - 2.5) * 0.03;
        const delay = [0.24 * i, i >= 3 ? 0.8 : 0, (5 - i) * 0.205, i * 0.114][
          v
        ];
        if (v === 2)
          for (const side of sides)
            put(width * (axis + side * (0.18 + i * 0.042)), delay);
        else put(width * (axis + (v === 1 ? 0.32 * ((i % 3) - 1) : q)), delay);
      }
      break;
    case "relay":
      for (let i = 0; i < 6; i++) {
        const a = axis + (i - 2.5) / 6;
        put(
          width * a,
          [
            0.49 * (3 - Math.abs(a)),
            0.26 * (a + 3),
            0.255 * (3 + a * (1 - 2 * (i % 2))),
            0.42 * Math.abs(a) + 0.083 * Math.abs(i - 2.5),
          ][v] +
            0.061 * fract(key * 0.07 + i * 0.754878),
        );
      }
      break;
    case "wave":
    case "zipper":
      for (let i = 0; i < 24; i++) {
        const slot = (i + 0.5) / 24,
          a = axis + slot - 0.5,
          side = i % 2,
          t = (a + 3) / 6;
        const delay =
          name === "wave"
            ? [
                0.305 * (3 + a),
                0.65 * (3 - Math.abs(a)),
                0.81 * slot + 0.33 * edge,
                0.56 +
                  0.53 * Math.cos(a * 4.18879) * (2 * side - 1) +
                  0.73 * side,
              ][v] +
              0.041 * fract(0.057 * key + 0.754878 * i)
            : [
                1.95 * t,
                3.48 * Math.min(t, 1 - t),
                3.56 * Math.abs(t - 0.5),
                1.87 * (side ? 1 - t : t),
              ][v] +
              0.025 * fract(0.119 * key + 0.754878 * i);
        put(width * a, delay);
      }
      break;
    case "waterfall": {
      if (v === 0) {
        for (let i = 0; i < 4; i++)
          put(
            width * (axis + (i + 0.5) / 4 - 0.5),
            0,
            curtainDuration,
            z + unit * 0.52 * (fract((axis * 4 + i) * 0.754878 + 0.41) - 0.5),
          );
        break;
      }
      // Match shader precision before sin and fract, where a small change
      // to the packet seed can otherwise shift an entire group of carriers.
      const f = Math.fround,
        n = 3 + Math.floor(f(3 * fract(f(key * f(0.61803)))));
      for (let i = 0; i < n; i++) {
        const group = (m) =>
          fract(f(f(Math.sin(f(f(m) * (i + key / 64)))) * f(527.43)));
        const a = axis + (i + 0.24 + 0.52 * group(14.13)) / n - 0.5;
        const angle = 6.283185 * a,
          seed = group(10.71);
        const h = Math.max(0, Math.min(1, (Math.cos(angle) + 0.22) / 0.47));
        const delay =
          [
            0,
            (0.58 * Math.abs(a)) / 3 + 0.19 * seed,
            0.42 * h * h * (3 - 2 * h) + 0.22 * seed,
            0.23 * (1 + Math.sin(angle)) + 0.29 * seed,
          ][v] +
          0.12 * fract(key * 0.33);
        put(width * a, delay, 0.63);
      }
      break;
    }
  }
  return ports;
}
