import { add, cross, mul, noise, sat, unit } from "./geometry.js";

const { sin, cos, sqrt, abs } = Math;

export function createModel(seed) {
  let rng = seed;
  function rand() {
    rng = (Math.imul(rng, 1664525) + 1013904223) | 0;
    return (rng >>> 0) / 4294967296;
  }
  const rnd = () => rand() * 2 - 1,
    between = (a, b) => a + rand() * (b - a);
  const maxCount = 2_000_000;
  const P = new Float32Array(maxCount * 3),
    S = new Float32Array(maxCount * 3),
    C = new Float32Array(maxCount * 3),
    Q = new Float32Array(maxCount * 4);
  const O = new Float32Array(maxCount);
  let count = 0;
  function put(
    x,
    y,
    z,
    sx,
    sy,
    sz,
    r,
    g,
    b,
    alpha = 1,
    vx = 1,
    vy = 0,
    vz = 0,
  ) {
    if (count >= maxCount) throw Error("Tree exceeds capacity");
    const i = count * 3,
      k = count * 4;
    P[i] = x;
    P[i + 1] = y;
    P[i + 2] = z;
    S[i] = sx;
    S[i + 1] = sy;
    S[i + 2] = sz;
    C[i] = r;
    C[i + 1] = g;
    C[i + 2] = b;
    O[count] = alpha;
    if (vx < -0.999999) {
      Q[k + 2] = 1;
    } else {
      const f = 1 / sqrt(2 + 2 * vx);
      Q[k + 1] = -vz * f;
      Q[k + 2] = vy * f;
      Q[k + 3] = (1 + vx) * f;
    }
    count++;
  }
  // The long axis is already aligned with a stem or leaf lobe. Rotate
  // about it so the local Z axis gives the shader the surface normal.
  function orient(nx, ny, nz) {
    const k = 4 * (count - 1);
    const y = Q[k + 1],
      z = Q[k + 2],
      w = Q[k + 3];
    const dy = -2 * z * w * nx + (1 - 2 * z * z) * ny + 2 * y * z * nz;
    const dz = 2 * y * w * nx + 2 * y * z * ny + (1 - 2 * y * y) * nz;
    const half = Math.atan2(-dy, dz) * 0.5;
    const c = cos(half),
      s = sin(half);
    Q[k] = w * s;
    Q[k + 1] = y * c + z * s;
    Q[k + 2] = z * c - y * s;
    Q[k + 3] = w * c;
  }
  function blade(origin, dir, span, size, hue, dropped = false) {
    const [x, y, z] = origin;
    const normal = cross(dir, span);
    const pigment = (0.72 + 0.22 * rand()) * (dropped ? 1.04 : 0.94);
    const autumn = sat(
      hue + 0.24 * rnd() + 0.125 * (y - 3.7) + 0.056 * x - 0.08,
    );
    const gold =
      sat(0.56 * autumn + 0.12 + 0.42 * noise(x * 0.89 + z * 0.67, y * 1.47)) **
      2;
    const green = !dropped && autumn < 0.065 && rand() < 0.113;
    const r = green ? 0.48 : 0.74 + rand() * 0.21;
    const g = green ? 0.335 : 0.1185 + 0.263 * gold + rand() * 0.068;
    const b = green ? 0.067 : 0.0655 + rand() * 0.051;
    // Side lobes fold up along the midrib, or droop, by a different amount per leaf.
    const fold = 0.16 + 0.3 * noise(x * 9.1 + z * 5.3, y * 7.7);
    const lobeCount = 5;
    for (let k = 0; k < lobeCount; k++) {
      const j = k - ((lobeCount - 1) >> 1);
      const l = j === 0 ? 1 : abs(j) === 1 ? 0.81 : 0.526;
      const a = j * 0.574;
      const v = unit(
        add(add(mul(dir, cos(a)), span, sin(a)), normal, fold * abs(sin(a))),
      );
      const tip = size * l;
      const p = add(origin, v, tip * 0.51);
      const light = pigment * (1 + 0.1 * rnd());
      put(
        ...p,
        tip * 0.284,
        size * 0.097,
        size * 0.029,
        r * light,
        g * light,
        b * light,
        dropped ? 0.998 : 0.82,
        ...v,
      );
      orient(...add(normal, span, -fold * sin(a)));
    }
  }

  return {
    P,
    S,
    C,
    Q,
    O,
    baseSeed: seed,
    put,
    orient,
    blade,
    rand,
    rnd,
    between,
    get count() {
      return count;
    },
    get seed() {
      return rng;
    },
    set seed(next) {
      rng = next;
    },
  };
}
