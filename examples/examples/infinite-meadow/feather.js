const { abs, hypot, max, min, round, sqrt } = Math;

export const smooth = (a, b, x) => {
  const t = min(1, max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Lay the barbs of one feather. The shaft runs along +Z from the root, the
 * leading vane points to `side` along X, and +Y faces up.
 */
export function layFeather(rand, shape, put) {
  const { length, width, side = 1, detail = 0.0052 } = shape;
  const { lead = 0.4, point = 0.5, curve = 0, droop = 0.05 } = shape;
  const {
    camber = 0.09,
    from = 0.05,
    taper = 0,
    columns = 9,
    cut = 2.4,
  } = shape;

  // The trailing vane is cut off obliquely, so that closed tips form one edge.
  const outline = (u, v) => {
    const tip = max(0, (u - point) / (1 - point));
    return (
      (v > 0 ? lead : 1 - lead) *
      width *
      (0.35 + 0.65 * smooth(from, from + 0.24, u)) *
      (1 - taper * smooth(0.12, 0.72, u)) *
      sqrt(max(0, 1 - tip ** (v > 0 ? 3.2 : cut)))
    );
  };
  // `v` runs from the trailing edge at -1 across the shaft to 1.
  const surface = (u, v) => {
    const across = v * outline(u, v);
    return [
      side * (across - curve * length * u * u),
      -droop * length * u * u - (camber * across * across) / width,
      u * length,
    ];
  };
  const normal = (u, v) => {
    const a = surface(min(1, u + 0.01), v),
      b = surface(max(0, u - 0.01), v);
    const slope = (a[1] - b[1]) / (a[2] - b[2]);
    const roll = (2 * camber * v * outline(u, v) * side) / width;
    const n = hypot(roll, 1, slope);
    return [roll / n, 1 / n, -slope / n];
  };

  const rows = round(((1 - from) * length) / detail);
  for (const vane of [-1, 1]) {
    // Worn vanes split here and there, which leaves notches in the edge.
    const splits = [rand(), rand(), rand()].map((r) => 0.25 + 0.95 * r);
    const cols = max(1, round(columns * (vane > 0 ? lead : 1 - lead)));
    for (let row = 0; row < rows; row++) {
      const root = from + ((row + 0.5) / rows) * (1 - from);
      const split = splits.reduce(
        (most, at) => max(most, smooth(0.035, 0, abs(root - at))),
        0,
      );
      const w = outline(root, vane) * (1 - 0.4 * split);
      // Barbs lean towards the tip and lie closer to it on the leading vane.
      const lean = min(w * (vane > 0 ? 2.1 : 1.45), (1 - root) * length * 0.92);
      const tone = 0.9 + 0.2 * rand();
      const stray = rand() < 0.05 ? 0.012 : 0;
      let last = surface(root, 0);
      for (let col = 0; col < cols; col++) {
        const at = (t) => {
          const u = min(0.999, root + ((lean * t) / length) * (1 + stray * t));
          return [u, vane * t];
        };
        const [u, v] = at((col + 0.5) / cols);
        const p = surface(u, v),
          end = surface(...at((col + 1) / cols));
        const along = [end[0] - last[0], end[1] - last[1], end[2] - last[2]];
        const reach = hypot(...along) || 1e-5;
        last = end;
        put(p, normal(u, v), along, {
          length: max(0.0014, reach * 0.62),
          width: ((1 - from) * length * 0.62) / rows,
          u,
          v,
          tone,
        });
      }
    }
  }
  const shaft = round(rows * 0.6);
  for (let i = 0; i < shaft; i++) {
    const u = (i + 0.5) / shaft;
    const p = surface(u, 0);
    p[1] += 0.0012;
    put(p, normal(u, 0), [-2 * side * curve * u, -2 * droop * u, 1], {
      length: (length / shaft) * 0.6,
      width: 0.0021 * (1 - 0.75 * u) * sqrt(length / 0.3),
      u,
      v: 0,
      tone: 1,
      shaft: true,
    });
  }
}
