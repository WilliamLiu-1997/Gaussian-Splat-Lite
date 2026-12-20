const { sqrt, abs, max, min, floor, exp } = Math;
const TAU = Math.PI * 2;
const add = (a, b, k = 1) => [
  a[0] + k * b[0],
  a[1] + k * b[1],
  a[2] + k * b[2],
];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const len = (a) => sqrt(dot(a, a));
const unit = (a) => mul(a, 1 / (len(a) || 1));
const UP = [0, 1, 0],
  X = [1, 0, 0];
const side = (a) => unit(cross(a, abs(a[1]) > 0.95 ? X : UP));
const mix = (a, b, t) => a + t * (b - a),
  sat = (x) => min(1, max(0, x));
function hash(x, y) {
  let h = Math.imul(x, 1597334677) ^ Math.imul(y, 3812015801);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 13)) & 65535) / 32767.5 - 1;
}
function noise(x, y) {
  let i = floor(x),
    j = floor(y),
    u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  return mix(
    mix(hash(i, j), hash(i + 1, j), u),
    mix(hash(i, j + 1), hash(i + 1, j + 1), u),
    v,
  );
}
function floorY(x, z) {
  const r2 = x * x + z * z;
  const hill =
    0.298 * exp(-0.109 * ((x + 0.78) ** 2 + z * z)) -
    0.27 +
    0.064 * noise(x * 0.38 + 2, z * 0.48);
  const near =
    hill +
    0.14 * noise(x * 0.83 + 14, z * 0.87) +
    0.054 * noise(x * 2.3, z * 2.3);
  if (r2 < 36) return near + 0.24 * exp(-0.46 * r2) - 0.02;
  const t = sat((sqrt(r2) - 6) / 12);
  const u = sat((sqrt(r2) - 15) / 34);
  return (
    near * (1 - 0.64 * t) -
    0.02 +
    t *
      t *
      (3 - 2 * t) *
      (0.57 * noise(x * 0.17, z * 0.16) + 0.38 * noise(z * 0.085, x * 0.092)) +
    u *
      u *
      (3 - 2 * u) *
      (-0.18 +
        1.74 * noise(x * 0.051, z * 0.049) +
        1.25 * noise(z * 0.025, x * 0.028))
  );
}

export {
  TAU,
  UP,
  add,
  cross,
  dot,
  floorY,
  len,
  mix,
  mul,
  noise,
  sat,
  side,
  unit,
};
