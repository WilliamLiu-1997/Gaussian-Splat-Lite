// Trace where the bed turns solid: the segments carry the water's faces against
// vertical walls, and the distance tells which points lie inside them.
export function traceWalls({ nx, nz, cell, minX, minZ, solid, isSolid }) {
  const x = (i) => minX + (i + 0.5) * cell;
  const z = (j) => minZ + (j + 0.5) * cell;
  const crossings = new Map();

  // Bisect between a free and a solid cell center.
  function crossing(key, ax, az, bx, bz) {
    let point = crossings.get(key);
    if (point) return point;
    const from = isSolid(ax, az);
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      if (isSolid(ax + (bx - ax) * mid, az + (bz - az) * mid) === from)
        lo = mid;
      else hi = mid;
    }
    const t = (lo + hi) / 2;
    point = { x: ax + (bx - ax) * t, z: az + (bz - az) * t, nx: 0, nz: 0 };
    crossings.set(key, point);
    return point;
  }

  const segments = [];
  const buckets = new Map();
  for (let j = 0; j < nz - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const c = i + j * nx;
      const s00 = solid[c];
      const s10 = solid[c + 1];
      const s01 = solid[c + nx];
      const s11 = solid[c + nx + 1];
      const mixed = s00 + s10 + s01 + s11;
      if (mixed === 0 || mixed === 4) continue;
      const points = [];
      if (s00 !== s10) points.push(crossing(2 * c, x(i), z(j), x(i + 1), z(j)));
      if (s10 !== s11)
        points.push(
          crossing(2 * (c + 1) + 1, x(i + 1), z(j), x(i + 1), z(j + 1)),
        );
      if (s01 !== s11)
        points.push(crossing(2 * (c + nx), x(i), z(j + 1), x(i + 1), z(j + 1)));
      if (s00 !== s01)
        points.push(crossing(2 * c + 1, x(i), z(j), x(i), z(j + 1)));
      // A solid corner tells which side of the segment the wall is on.
      const sx = x(s00 || (!s10 && s01) ? i : i + 1);
      const sz = z(s00 || s10 ? j : j + 1);
      for (let k = 0; k + 1 < points.length; k += 2) {
        let a = points[k];
        let b = points[k + 1];
        let ox = b.z - a.z;
        let oz = a.x - b.x;
        const length = Math.hypot(ox, oz);
        if (length < cell * 1e-3) continue;
        if (ox * (sx - a.x) + oz * (sz - a.z) < 0) {
          [a, b] = [b, a];
          ox = -ox;
          oz = -oz;
        }
        for (const p of [a, b]) {
          p.nx += ox;
          p.nz += oz;
        }
        const segment = { a, b, length };
        segments.push(segment);
        if (!buckets.has(c)) buckets.set(c, []);
        buckets.get(c).push(segment);
      }
    }
  const points = [...crossings.values()];
  const normalize = (p) => {
    const length = Math.hypot(p.nx, p.nz) || 1;
    p.nx /= length;
    p.nz /= length;
  };
  points.forEach(normalize);
  // The grid wobbles the traced normals by a few degrees, and the water's
  // faces magnify that into jagged reflections and refractions. Smooth the
  // normals along the wall over a few cells.
  for (const p of points) p.links = [];
  for (const { a, b } of segments) {
    a.links.push(b);
    b.links.push(a);
  }
  for (let pass = 0; pass < 6; pass++) {
    const next = points.map((p) => {
      let nx = p.nx;
      let nz = p.nz;
      for (const q of p.links) {
        nx += 0.5 * q.nx;
        nz += 0.5 * q.nz;
      }
      return [nx, nz];
    });
    points.forEach((p, k) => {
      [p.nx, p.nz] = next[k];
      normalize(p);
    });
  }
  // How fast the wall turns, in radians per unit of length.
  for (const p of points) {
    p.bend = 0;
    if (p.links.length !== 2) continue;
    const [a, b] = p.links;
    const turn = Math.acos(Math.min(1, a.nx * b.nx + a.nz * b.nz));
    p.bend =
      turn /
      (Math.hypot(a.x - p.x, a.z - p.z) + Math.hypot(b.x - p.x, b.z - p.z) ||
        1);
  }

  // Signed distance to the wall, positive on the water's side, within a narrow band.
  const band = 4;
  const distance = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const px = x(i);
      const pz = z(j);
      let best = (band * cell) ** 2;
      for (let v = j - band; v < j + band; v++)
        for (let u = i - band; u < i + band; u++) {
          if (u < 0 || v < 0 || u >= nx - 1 || v >= nz - 1) continue;
          const list = buckets.get(u + v * nx);
          if (!list) continue;
          for (const { a, b } of list) {
            const ex = b.x - a.x;
            const ez = b.z - a.z;
            const t = Math.min(
              1,
              Math.max(
                0,
                ((px - a.x) * ex + (pz - a.z) * ez) / (ex * ex + ez * ez),
              ),
            );
            const dx = px - a.x - ex * t;
            const dz = pz - a.z - ez * t;
            best = Math.min(best, dx * dx + dz * dz);
          }
        }
      distance[i + j * nx] = (solid[i + j * nx] ? -1 : 1) * Math.sqrt(best);
    }

  const wall = new Float32Array(segments.length * 8);
  const bends = new Float32Array(segments.length);
  segments.forEach(({ a, b }, i) => {
    wall.set([a.x, a.z, a.nx, a.nz, b.x, b.z, b.nx, b.nz], i * 8);
    bends[i] = (a.bend + b.bend) / 2;
  });
  return {
    // [ax, az, anx, anz, bx, bz, bnx, bnz] per segment; normals point into the wall.
    segments: wall,
    // How fast each segment turns, in radians per unit of length.
    bends,
    distance,
  };
}
