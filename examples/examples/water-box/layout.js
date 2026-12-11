// Decide where every splat rests. The modifier in water.js then moves and
// shades each one by the kind it finds in the color:
//   red 0, blue 0  on the bed, to be lifted to the water surface above it
//   red 1, blue under 0.45  on a wall, shown while it is under water; green
//                  holds its height above the bed as a fraction of the
//                  returned height, blue how fast the wall turns (see bendTag)
// How fast a wall turns, k radians per unit of length, kept below 0.45.
export const bendTag = (k) => (0.45 * k) / (k + 10);

export function layoutSplats(fluid, count) {
  const { nx, nz, cell, minX, minZ } = fluid.grid;
  const { distance, rim, bed } = fluid;
  const { segments: walls, bends } = fluid.walls;
  let lowest = Number.POSITIVE_INFINITY;
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++)
      lowest = Math.min(
        lowest,
        bed(minX + (i + 0.5) * cell, minZ + (j + 0.5) * cell),
      );
  const tallest = Number.isFinite(rim) ? rim - lowest : 1;
  const centers = new Float32Array(count * 3);
  const scales = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const quaternions = new Float32Array(count * 4);
  let used = 0;
  let seed = 11;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  // How far a place is from the nearest wall; negative inside one.
  function room(x, z) {
    const gx = Math.min(nx - 1.001, Math.max(0, (x - minX) / cell - 0.5));
    const gz = Math.min(nz - 1.001, Math.max(0, (z - minZ) / cell - 0.5));
    const i = Math.floor(gx);
    const j = Math.floor(gz);
    const tx = gx - i;
    const c = i + j * nx;
    return (
      (distance[c] * (1 - tx) + distance[c + 1] * tx) * (1 - gz + j) +
      (distance[c + nx] * (1 - tx) + distance[c + nx + 1] * tx) * (gz - j)
    );
  }
  const inside = (x, z) => room(x, z) > 0;
  // A splat's thin axis is its Z: turn it towards a direction.
  function add(x, y, z, size, r, g, b, ax, ay, az) {
    if (used < count) {
      centers.set([x, y, z], used * 3);
      scales.set([size, size, size * 0.12], used * 3);
      colors.set([r, g, b], used * 3);
      const w = 1 + az;
      const length = Math.hypot(ax, ay, w);
      quaternions.set(
        w < 1e-4 ? [1, 0, 0, 0] : [-ay / length, ax / length, 0, w / length],
        used * 4,
      );
    }
    used++;
  }
  const height = (x, z, fallback) => {
    const y = bed(x, z);
    return Number.isFinite(y) ? y : fallback;
  };

  function build(spacing) {
    used = 0;
    seed = 11;
    // Surface: a jittered hexagonal lattice inside the walls.
    const row = spacing * Math.sqrt(0.75);
    for (let r = 0, z = minZ; z < minZ + nz * cell; r++, z += row)
      for (
        let x = minX + (r % 2) * 0.5 * spacing;
        x < minX + nx * cell;
        x += spacing
      ) {
        const px = x + (random() - 0.5) * 0.5 * spacing;
        const pz = z + (random() - 0.5) * 0.5 * spacing;
        const y = bed(px, pz);
        if (Number.isFinite(y) && inside(px, pz))
          add(px, y, pz, spacing * 0.62, 0, 0, 0, 0, 0, 1);
      }

    // Walls that are tall enough for water to stand against.
    const wall = spacing * 1.5;
    if (Number.isFinite(rim))
      for (let s = 0; s < walls.length; s += 8) {
        const [ax, az, anx, anz, bx, bz, bnx, bnz] = walls.subarray(s, s + 8);
        const turn = bendTag(bends[s / 8]);
        const base = bed(
          (ax + bx) / 2 - (anx + bnx) * 0.3 * cell,
          (az + bz) / 2 - (anz + bnz) * 0.3 * cell,
        );
        if (!(base < rim - 0.05)) continue;
        const rows = Math.ceil((rim - base) / wall);
        const columns = Math.floor(
          Math.hypot(bx - ax, bz - az) / wall + random(),
        );
        for (let p = 0; p < columns; p++)
          for (let q = 0; q < rows; q++) {
            const t = (p + 0.5 + (random() - 0.5) * 0.5) / columns;
            const v = (q + 0.5 + (random() - 0.5) * 0.5) / rows;
            const ox = anx + (bnx - anx) * t;
            const oz = anz + (bnz - anz) * t;
            const length = Math.hypot(ox, oz) || 1;
            add(
              ax + (bx - ax) * t,
              base + (rim - base) * v,
              az + (bz - az) * t,
              wall * 0.62,
              1,
              ((rim - base) * v) / tallest,
              turn,
              ox / length,
              0,
              oz / length,
            );
          }
      }
  }

  // Find the spacing that spends the count.
  let spacing = Math.sqrt((nx * nz * cell * cell) / count);
  build(spacing);
  for (let pass = 0; pass < 4; pass++) {
    spacing *= Math.sqrt(used / count);
    build(spacing);
  }
  while (used > count) {
    spacing *= 1.005;
    build(spacing);
  }

  // The last pass made a few less than count.
  const made = (values, each) => values.slice(0, used * each);
  return {
    centers: made(centers, 3),
    scales: made(scales, 3),
    colors: made(colors, 3),
    quaternions: made(quaternions, 4),
    height: tallest,
    lowest,
  };
}

// For an eye in the water: where it sees the surface, a splat of the lattice
// above covers many pixels close by and a small part of one far away. These
// splats stand around the eye instead, as many in every part of its view:
// each marks a line of sight, which the modifier follows to the surface. They
// reach from straight overhead down to lowest, the sine of the angle over
// level, and rest on the level plane 1 over the eye: scaled by the height of
// the surface over the eye, that is where they would meet it if it were
// level. spacing is the angle between neighbours.
export function layoutAround(count, lowest = 0.04) {
  const centers = new Float32Array(count * 3);
  const turn = Math.PI * (3 - Math.sqrt(5));
  for (let k = 0; k < count; k++) {
    const y = 1 - ((k + 0.5) / count) * (1 - lowest);
    const flat = Math.sqrt(1 - y * y) / y;
    centers.set(
      [flat * Math.cos(k * turn), 1, flat * Math.sin(k * turn)],
      k * 3,
    );
  }
  return {
    centers,
    spacing: Math.sqrt((2 * Math.PI * (1 - lowest)) / count),
  };
}

// How far every place is from the nearest wall, negative inside one: a net
// like those of the fluid, for the modifier to read.
export function wallNet(fluid, size = 16) {
  const { x, z, stepX, stepZ } = fluid.heights;
  const scale = (size - 3) / (fluid.heights.size - 3);
  const net = {
    size,
    x,
    z,
    stepX: stepX / scale,
    stepZ: stepZ / scale,
    values: new Float32Array(size * size),
  };
  const walls = fluid.walls.segments;
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const px = x + (i - 1) * net.stepX;
      const pz = z + (j - 1) * net.stepZ;
      let best = 1;
      for (let s = 0; s < walls.length; s += 8) {
        const ex = walls[s + 4] - walls[s];
        const ez = walls[s + 5] - walls[s + 1];
        const t = Math.min(
          1,
          Math.max(
            0,
            ((px - walls[s]) * ex + (pz - walls[s + 1]) * ez) /
              (ex * ex + ez * ez),
          ),
        );
        best = Math.min(
          best,
          (px - walls[s] - ex * t) ** 2 + (pz - walls[s + 1] - ez * t) ** 2,
        );
      }
      net.values[i + size * j] =
        (Number.isFinite(fluid.bed(px, pz)) ? 1 : -1) * Math.sqrt(best);
    }
  // The surface that the net describes is smoother than its points: sharpen
  // them, so that it passes through the distances found.
  const { values } = net;
  for (const [along, across] of [
    [1, size],
    [size, 1],
  ]) {
    const smooth = values.slice();
    for (let a = 0; a < size; a++)
      for (let b = 1; b < size - 1; b++) {
        const k = a * across + b * along;
        values[k] -=
          (smooth[k - along] - 2 * smooth[k] + smooth[k + along]) / 6;
      }
  }
  return net;
}
