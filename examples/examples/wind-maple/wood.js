import { layOutBranches } from "./branches.js";

import {
  TAU,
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
} from "./geometry.js";

const { sin, cos, sqrt, abs, max, min, PI, floor, ceil, exp, pow } = Math;
// Bark splats are stretched along the stem, where the fissures run, and
// keep their full density across it.
const GRAIN = 1.45;

// Acer palmatum. Local coordinates in metres, Y up.
// Trunk and major leaders are art-directed. The twigs, blades, bark and roots grow from a seed.
export function growWood({ put, orient, rand, rnd, between }, bark) {
  // Average the bark map over the footprint of one splat. Detail finer than
  // the spacing would otherwise turn into a different shade on every splat.
  const taps = [
    [-0.75, 0.125],
    [-0.25, 0.375],
    [0.25, 0.375],
    [0.75, 0.125],
  ];
  const barkAt = (u, v, du, dv) => {
    let sum = 0;
    for (const [x, a] of taps)
      for (const [y, b] of taps)
        sum +=
          a *
          b *
          bark[
            (floor(u * 512 + x * du) & 511) +
              512 * (floor(v * 512 + y * dv) & 511)
          ];
    return sum / 255;
  };
  // Use a continuous transported frame. Each cross-section queries nearby
  // tapered segments on the other limbs to form a smooth branch collar.
  const stems = [],
    cells = new Map(),
    junctions = [];
  const cell = (i, j, k) => i + 256 * (j + 256 * k);
  function indexStem(path, radius, tip, id, total) {
    let h = 0;
    for (let j = 1; j < path.length; j++) {
      const a = path[j - 1],
        b = path[j],
        d = add(b, a, -1),
        l = len(d);
      if (l < 1e-6) continue;
      const r = radiusAt(radius, tip, h / total, id),
        dr = radiusAt(radius, tip, (h + l) / total, id) - r;
      h += l;
      const e = r + min(0.16, r * 0.89),
        segment = { a, d, r, dr, id, inv: 1 / (l * l) };
      const lo = a.map((v, i) => floor((min(v, b[i]) - e) * 4)),
        hi = a.map((v, i) => floor((max(v, b[i]) + e) * 4));
      for (let i = lo[0]; i <= hi[0]; i++)
        for (let j = lo[1]; j <= hi[1]; j++)
          for (let k = lo[2]; k <= hi[2]; k++) {
            const key = cell(i, j, k);
            if (!cells.has(key)) cells.set(key, []);
            cells.get(key).push(segment);
          }
    }
  }
  function radiusAt(r, tip, t, id) {
    let base = mix(tip, r, pow(1 - t, 1.25));
    if (id === 0)
      base *=
        1 +
        1.22 * exp(-t * 13) +
        0.156 * exp(-((t - 0.25) ** 2) * 410) -
        0.158 * sat((t - 0.264) * 24);
    else
      base *=
        1 +
        0.31 * exp(-t * 21) +
        0.099 * exp(-((t - 0.249) ** 2) * 230) -
        0.066 * sat((t - 0.27) * 14);
    // Ease out of the supporting limb instead of exposing the open
    // end of a thicker offshoot. Use the same taper in the distance
    // field, bark samples and inner wood.
    const joint = junctions[id];
    // Narrow laterals must taper from their actual parent diameter. A
    // short collar followed by the original flare creates a detached bulge.
    if (joint?.fine) {
      const taper = mix(tip * 0.934, joint.radius, pow(1 - t, 1.15));
      return taper * (1 + 0.025 * sin(t * 17) * sin(t * PI));
    }
    if (joint && t < joint.length) {
      const u = t / joint.length;
      base = mix(joint.radius, base, u * (2 - u));
    }
    return base;
  }
  // Grain, fluting and fine fissures are all sampled in arc-length space.
  function skin(path, total, radius, tip, seed, id) {
    let h = 0,
      next = 0,
      U = side(unit(add(path[1], path[0], -1)));
    const tangents = path.map((_p, i) =>
      unit(add(path[min(i + 1, path.length - 1)], path[max(i - 1, 0)], -1)),
    );
    for (let j = 1; j < path.length; j++) {
      const a = path[j - 1],
        b = path[j],
        span = add(b, a, -1),
        L = len(span);
      if (L < 0.00001) continue;
      while (next < h + L) {
        const t = next / total,
          along = (next - h) / L,
          mid = add(a, span, along);
        const dir = unit(
          add(mul(tangents[j - 1], 1 - along), tangents[j], along),
        );
        const V = unit(cross(dir, U));
        U = unit(cross(V, dir));
        const r = radiusAt(radius, tip, t, id);
        // Continue the bark shell through the last fork. Scale down both
        // the relief and the sample footprint with the local stem radius.
        const fine = sat((0.037 - r) / 0.027);
        const major = sat((r - 0.065) * 9),
          root = mid[1] < 0.5 && id > 0;
        // Finer cross-sections where the bark turns out of the trunk.
        const fork =
          id === 0
            ? sat(1 - abs(mid[1] - 2.22) / 1.22)
            : junctions[id]
              ? sat(1 - next / (radius * 4))
              : 0;
        const delta =
          ((root ? 0.0067 : mix(0.0084, 0.00314, major)) * (1 - 0.15 * fine)) /
          (1 + 0.32 * fork);
        const N = max(8, ceil((TAU * r) / delta)),
          shift = rand();
        const repeats = max(1, Math.round((TAU * radius) / 0.85));
        const du = (512 * repeats) / N,
          dv = 512 * 0.78 * 1.15 * GRAIN * delta;
        for (let m = 0; m < N; m++) {
          const f = (m + shift + rnd() * 0.13) / N,
            theta = TAU * f;
          let nx = U[0] * cos(theta) + V[0] * sin(theta),
            ny = U[1] * cos(theta) + V[1] * sin(theta),
            nz = U[2] * cos(theta) + V[2] * sin(theta);
          const jitter = delta * rnd() * 0.33,
            d = next + jitter;
          const twist =
            theta +
            0.22 * d +
            0.069 * sin(theta * 3 - d * 2 + seed) +
            0.045 * sin(d * 4 + theta * 6);
          const warp = noise(13 * cos(theta) + d, 13 * sin(theta) + d * 3);
          const flute =
            sin(twist * 6 + seed) +
            0.49 * sin(twist * 11 + d) +
            0.39 * sin(theta * 3 - d * 3);
          const bole = id === 0;
          const amp = bole ? 0.048 + 0.145 * exp(-t * 11) : 0.045;
          // Raised wood fibres climb out of the buttresses and bend around the crotch.
          const rib = sin(
            theta * 5 + 0.48 * sin(3 * theta + 2 * d) + d * 0.78 + seed,
          );
          const ridge = pow(sat(0.56 + 0.48 * rib), 3);
          const collar = exp(-((d - 1.34) ** 2) * 12);
          const buttress = bole
            ? (ridge - 0.28) * (0.38 * exp(-t * 9) + 0.107 + 0.137 * collar)
            : 0.029 * ridge;
          // Irregular growth around healed pruning wounds on the trunk.
          const dx = theta - 3.61 + 0.89 * (d - 1.041);
          const scar =
            id === 0
              ? sqrt(((d - 1.041) * 10.55) ** 2 + (sin(dx * 0.5) * 6.14) ** 2)
              : 8;
          const knot = exp(-scar * scar * 1.48);
          const lip =
            scar - 0.83 - 0.066 * warp - 0.047 * sin(24 * dx + 19 * d);
          const ring = exp(-lip * lip * 19);
          const wound = sat((-lip - 0.19) * 12);
          const rad =
            r *
              (1 +
                amp * flute +
                0.039 * warp +
                buttress +
                0.016 * noise(d * 13, seed)) +
            0.029 * ring -
            0.022 * knot +
            0.015 * exp(-scar * scar * 0.43);
          const bx = mid[0] + dir[0] * jitter,
            by = mid[1] + dir[1] * jitter,
            bz = mid[2] + dir[2] * jitter;
          let x = bx + nx * rad,
            y = by + ny * rad,
            z = bz + nz * rad;
          if (y < 0.5 && y < floorY(x, z) - 0.018) continue;
          const nearby = cells.get(
            cell(floor(x * 4), floor(y * 4), floor(z * 4)),
          );
          let dist = 10,
            ox = 0,
            oy = 0,
            oz = 0,
            other = 0,
            owner = -1;
          if (nearby)
            for (let k = 0; k < nearby.length; k++) {
              const seg = nearby[k];
              if (seg.id === id) continue;
              const xx = x - seg.a[0],
                yy = y - seg.a[1],
                zz = z - seg.a[2],
                v = seg.d;
              const u = sat((xx * v[0] + yy * v[1] + zz * v[2]) * seg.inv);
              const dx = xx - v[0] * u,
                dy = yy - v[1] * u,
                dz = zz - v[2] * u,
                s = sqrt(dx * dx + dy * dy + dz * dz);
              const sr = seg.r + seg.dr * u;
              if (s - sr < dist) {
                dist = s - sr;
                ox = dx / (s + 0.00001);
                oy = dy / (s + 0.00001);
                oz = dz / (s + 0.00001);
                other = sr;
                owner = seg.id;
              }
            }
          const blend = min(0.135, min(r, other) * 0.83) + 0.0001;
          // A limb has no end cap at its attachment. Never punch a matching
          // socket into the parent: its bark must run through the entire fork.
          // Discard only the part of the child buried well inside older wood.
          if (owner < id && dist < -0.32 * other - 1.25 * delta) continue;
          const weight = 0.44 * sat(1 - abs(dist) / blend);
          const push = blend * weight * weight;
          // Blend the lighting normal but keep geometric relief radial.
          const rx = nx,
            ry = ny,
            rz = nz;
          const inv =
            1 /
            sqrt(
              max(
                0.17,
                1 -
                  2 * weight * (1 - weight) * (1 - nx * ox - ny * oy - nz * oz),
              ),
            );
          nx = mix(nx, ox, weight) * inv;
          ny = mix(ny, oy, weight) * inv;
          nz = mix(nz, oz, weight) * inv;
          const u =
            (twist / TAU) * repeats +
            seed +
            warp * 0.006 +
            0.092 * knot * sin(dx);
          const v = d * 0.78 + seed + 0.014 * sin(7 * theta) + 0.055 * knot;
          const tex = barkAt(u, v, du, dv),
            slope = barkAt(u + 0.005, v, du, dv) - barkAt(u - 0.005, v, du, dv);
          const grain = noise(u * 142, v * 31) + 0.62 * noise(u * 319, v * 69);
          // Interrupt longitudinal fissures with torn plates of different lengths.
          const plate = noise(39 * u + 0.28 * grain, 9 * v + 0.22 * warp);
          const channel = noise(u * 29 + plate * 0.34, v * 3.9) + grain * 0.073;
          const fissure = sat(1 - abs(channel) * 5.8) * (0.67 + 0.33 * plate);
          const edge = sat(1 - abs(channel - 0.205) * 7);
          const seam = pow(
            sat(1 - abs(noise(u * 43, v * 7) + 0.092 * grain) * 6.5),
            2,
          );
          const crack = sat(
            pow(sat(1.45 - tex * 3.22), 2) +
              0.47 * seam +
              0.97 * knot +
              0.95 * fissure,
          );
          const chips = noise(u * 156, v * 171);
          const relief =
            ((tex - 0.36) * 0.012 -
              0.009 * crack +
              0.0012 * grain +
              0.001 * chips +
              0.004 * plate +
              0.0021 * edge) *
            min(1, r / 0.041);
          x += rx * (push + relief);
          y += ry * (push + relief);
          z += rz * (push + relief);
          const grad =
            0.24 * cos(twist * 6 + seed) +
            0.17 * cos(twist * 11 + d) +
            slope * 1.63 +
            0.098 * grain +
            0.31 * edge +
            0.245 * plate +
            0.51 * ridge * cos(theta * 5 + 0.78 * d + seed);
          const tx = dir[1] * nz - dir[2] * ny,
            ty = dir[2] * nx - dir[0] * nz,
            tz = dir[0] * ny - dir[1] * nx;
          const lx = nx - grad * tx,
            ly = ny - grad * ty,
            lz = nz - grad * tz;
          const sky = sat(0.32 + 0.52 * ly);
          const ao =
            (1 - 0.57 * weight) *
            (1 - 0.67 * crack) *
            (0.59 + 0.41 * sat((y - floorY(x, z)) * 6));
          const patch =
            noise(x * 6 + z * 3, y * 5) +
            0.48 * noise(z * 21 - x * 13, y * 19) +
            0.35 * noise(x * 58, y * 59 + z * 31) +
            0.2 * chips;
          const lichen =
            sat((patch + 0.29 * ny + 0.15 * warp - 0.765) * 4) * sat(1 - crack);
          const moss = sat(
            (0.497 -
              y +
              patch * 0.278 +
              ny * 0.29 +
              0.094 * rnd() +
              0.165 * ridge) *
              3.8,
          );
          const val =
            (0.135 +
              0.547 * tex +
              0.034 * grain +
              0.041 * chips +
              0.051 * warp +
              0.047 * rnd() +
              0.054 * ring +
              0.086 * edge +
              0.062 * plate) *
            ao;
          const light = 0.65 + 0.49 * sky;
          const fibre = abs(
            noise(u * 24 + 0.24 * plate, v * 3.8 + 0.11 * grain),
          );
          const split = pow(sat(1 - fibre * 6.7), 2);
          const rim = sat(1 - abs(fibre - 0.168) * 11);
          const fold = 1 - 0.85 * split + 0.33 * rim + 0.16 * plate;
          const cut =
            (0.253 + 0.034 * sin(scar * 56) + 0.053 * chips + 0.06 * grain) *
            0.71;
          const barkValue = val * light * fold;
          const b0 = mix(
            mix(barkValue, 0.178 * light + 0.046 * tex, fine * 0.41),
            cut,
            wound,
          );
          const g0 = (0.135 + 0.224 * rand() + 0.12 * patch) * ao * light;
          const red = mix(
            b0 * (1 + wound * 0.24) + lichen * 0.138,
            g0 * 0.84,
            moss,
          );
          const green = mix(b0 * 0.874 + lichen * 0.157, g0, moss);
          const blue = mix(
            b0 * (0.785 - 0.21 * wound) + lichen * 0.152,
            g0 * 0.44,
            moss,
          );
          put(
            x,
            y,
            z,
            delta * 0.804 * GRAIN,
            delta * 0.612,
            delta * 0.612,
            red,
            green,
            blue,
            0.907,
            ...dir,
          );
          orient(lx, ly, lz);
          // Sparse, narrow splats follow the fissures and pick up light
          // along the lifted edges of the plates. Keep them on the bark.
          if (r > 0.046 && moss < 0.72) {
            const trace = noise(u * 47, v * 5.2) + 0.038 * grain;
            if (abs(trace) < 0.081) {
              const litEdge = trace > 0.028;
              const tangent = unit(add(dir, [tx, ty, tz], 0.09 + warp * 0.21));
              const dark = litEdge ? 1.47 : 0.33;
              const lift = relief * 0.08 + (litEdge ? 0.0019 : 0.0013);
              put(
                x + nx * lift,
                y + ny * lift,
                z + nz * lift,
                delta * 1.17 * GRAIN,
                delta * 0.224,
                delta * 0.224,
                red * dark,
                green * dark,
                blue * dark,
                0.952,
                ...tangent,
              );
              orient(lx, ly, lz);
            }
          }
        }
        next += delta * 1.15 * GRAIN;
      }
      h += L;
    }
  }
  function limb(points, radius, tip, seed) {
    const path = [points[0]];
    // Catmull-Rom centreline and parallel transported bark coordinates.
    for (let j = 0; j < points.length - 1; j++) {
      const a = points[max(0, j - 1)],
        b = points[j],
        c = points[j + 1],
        d = points[min(points.length - 1, j + 2)];
      const steps = max(1, ceil(len(add(c, b, -1)) / 0.045));
      for (let n = 1; n <= steps; n++) {
        const u = n / steps,
          t = u * u;
        path.push(
          b.map(
            (v, i) =>
              v +
              0.5 *
                ((c[i] - a[i]) * u +
                  (2 * a[i] - 5 * v + 4 * c[i] - d[i]) * t +
                  (3 * (v - c[i]) + d[i] - a[i]) * t * u),
          ),
        );
      }
    }
    let total = 0;
    for (let j = 1; j < path.length; j++)
      total += len(add(path[j], path[j - 1], -1));
    // Resolve a fork against the existing parent, not a sibling that
    // also starts there. Includes limbs growing out of the end of a twig.
    const nearby = cells.get(cell(...points[0].map((v) => floor(v * 4))));
    if (nearby && points[0][1] > 0.8) {
      let host = 0;
      for (const seg of nearby) {
        const offset = add(points[0], seg.a, -1);
        const u = sat(dot(offset, seg.d) * seg.inv);
        if (u > 0.98 && len(add(offset, seg.d, -u)) < 0.0005)
          host = max(host, seg.r + seg.dr * u);
      }
      if (host > 0 && 1.31 * radius > host * 0.86) {
        const fine = host < 0.042 && radius < 0.045;
        junctions[stems.length] = {
          fine,
          radius: min(host * (fine ? 0.79 : 0.65), radius),
          length: min(0.23, (1.65 * radius) / total),
        };
      }
    }
    indexStem(path, radius, tip, stems.length, total);
    stems.push([path, total, radius, tip, seed, stems.length]);
    return stems[stems.length - 1];
  }
  const leaders = [];
  function branch(path, r, tip = 0.02, buds = 0) {
    const stem = limb(path, r * 0.78, tip * 0.58, rand() * 23);
    for (let i = 0; i < buds; i++) {
      const k = path.length - 1 - min(i, path.length - 2);
      const curve = stem[0],
        idx = curve.findIndex((p) => len(add(p, path[k], -1)) < 1e-5);
      leaders.push([stem, idx, unit(add(path[k], path[k - 1], -1)), rand()]);
    }
  }
  layOutBranches(branch, rnd, between);

  for (const stem of stems) skin(...stem);
  // Small, dark heartwood ellipsoids behind the bark. The collar SDF
  // can trim both intersecting shells at forks. Keep the original bark
  // relief and close those lines of sight without inflating the surface.
  for (const [path, total, radius, tip, seed, id] of stems) {
    let h = 0,
      next = 0;
    for (let j = 1; j < path.length; j++) {
      const a = path[j - 1],
        span = add(path[j], a, -1),
        L = len(span);
      if (L < 0.00001) continue;
      const dir = mul(span, 1 / L);
      while (next < h + L) {
        const mid = add(a, dir, next - h),
          r = radiusAt(radius, tip, next / total, id);
        if (r > 0.026 && mid[1] > -0.04) {
          const v = 0.108 + 0.027 * noise(mid[0] * 5 + seed, mid[1] * 6);
          put(
            ...mid,
            r * 0.188,
            r * 0.18,
            r * 0.18,
            v,
            v * 0.82,
            v * 0.68,
            0.923,
            ...dir,
          );
        }
        next += max(0.018, 0.74 * r);
      }
      h += L;
    }
  }
  // Spheres following the same centreline and taper as the bark.
  const blockers = [];
  for (const [path, total, radius, tip, , id] of stems) {
    let h = 0;
    for (let j = 1; j < path.length; j++) {
      const p = path[j - 1],
        d = add(path[j], p, -1),
        l = len(d);
      const r = radiusAt(radius, tip, h / total, id);
      const steps = max(1, ceil(l / max(0.027, 0.76 * r)));
      // A buried root would shade the ground on the sunward side of it.
      for (let k = 0; k < steps; k++) {
        const q = add(p, d, (k + 0.5) / steps);
        if (q[1] > floorY(q[0], q[2])) blockers.push(...q, r);
      }
      h += l;
    }
  }
  cells.clear();
  return { leaders, radiusAt, blockers };
}
