import { traceWalls } from "./walls.js";

const dry = 2e-4; // Depth below which a cell counts as dry.
const pin = 0.004; // Head a wetting front needs before it advances over dry ground.
const margin = 3; // Solid cells around the bounds.
const netSize = 32; // Control points per axis that describe the surface to the splats.
const churnSize = 16;
// Sea waves come as three trains at once, of other lengths and a little
// aslant to each other, so that their crests are short and come in sets:
// length as a share of the length asked for, turn in radians, and share of
// the push.
const trains = [
  { length: 1, turn: 0.04, share: 0.5 },
  { length: 1.31, turn: -0.2, share: 0.3 },
  { length: 0.77, turn: 0.24, share: 0.2 },
];
// How fast the flow evens out where a wave breaks: the share of the
// difference to its neighbours that goes in a second.
const evening = 13.2;
// For how long after the last sea waves the water soaks up what runs against
// them, and how fast it does, per second.
const lull = 5;
const soak = 4;
// Shallow-water height field on a staggered grid: water sloshes, breaks
// against walls, runs up slopes and spreads over dry ground.
//
// bounds is a local XZ Box2 (Vector2.y holds Z). bed(x, z) gives the
// ground height, or Infinity inside a wall. Recreate the fluid if the bed changes.
// level is the initial surface height, a number or level(x, z). Ground above
// it starts dry. rim caps the water height at walls. Smaller cells resolve
// finer waves at greater cost, and higher viscosity damps small waves faster.
export function createFluid({
  bounds,
  bed,
  level,
  cell = 0.025,
  rim = Number.POSITIVE_INFINITY,
  gravity = 9.81,
  viscosity = 0.002,
}) {
  const nx = Math.ceil((bounds.max.x - bounds.min.x) / cell) + 2 * margin;
  const nz = Math.ceil((bounds.max.y - bounds.min.y) / cell) + 2 * margin;
  const minX = bounds.min.x - margin * cell;
  const minZ = bounds.min.y - margin * cell;
  const n = nx * nz;
  const stride = nx + 1;
  const shortSide = Math.min(
    bounds.max.x - bounds.min.x,
    bounds.max.y - bounds.min.y,
  );
  const bedAt = (x, z) =>
    x > bounds.min.x && x < bounds.max.x && z > bounds.min.y && z < bounds.max.y
      ? bed(x, z)
      : Number.POSITIVE_INFINITY;
  const floor = new Float32Array(n);
  const solid = new Uint8Array(n);
  const rest = new Float32Array(n);
  for (let j = 0, c = 0; j < nz; j++)
    for (let i = 0; i < nx; i++, c++) {
      const x = minX + (i + 0.5) * cell;
      const z = minZ + (j + 0.5) * cell;
      const y = bedAt(x, z);
      if (!Number.isFinite(y)) {
        solid[c] = 1;
        continue;
      }
      floor[c] = y;
      const depth = (typeof level === "function" ? level(x, z) : level) - y;
      if (depth > dry) rest[c] = depth;
    }
  const walls = traceWalls({
    nx,
    nz,
    cell,
    minX,
    minZ,
    solid,
    isSolid: (x, z) => !Number.isFinite(bedAt(x, z)),
  });
  const { distance } = walls;

  // Faces between two free cells carry flow.
  const freeU = new Uint8Array(stride * nz);
  const freeW = new Uint8Array(nx * (nz + 1));
  for (let j = 1; j < nz - 1; j++)
    for (let i = 1; i < nx - 1; i++) {
      const c = i + j * nx;
      if (solid[c]) continue;
      freeU[c + j] = !solid[c - 1];
      freeW[c] = !solid[c - nx];
    }
  const lidded = Number.isFinite(rim);

  const depth = new Float32Array(n);
  const before = new Float32Array(n);
  const limit = new Float32Array(n).fill(1);
  const steep = new Float32Array(n);
  const u = new Float32Array(stride * nz);
  const w = new Float32Array(nx * (nz + 1));
  function sampleFace(values, width, x, z) {
    const i = Math.floor(x);
    const j = Math.floor(z);
    const tx = x - i;
    const tz = z - j;
    const a = i + j * width;
    return (
      (values[a] * (1 - tx) + values[a + 1] * tx) * (1 - tz) +
      (values[a + width] * (1 - tx) + values[a + width + 1] * tx) * tz
    );
  }

  const flowU = new Float32Array(u.length);
  const flowW = new Float32Array(w.length);
  const white = new Float32Array(n);
  const carried = new Float32Array(n);
  // How far the water at each cell has come from where it turned white.
  const driftX = new Float32Array(n);
  const driftZ = new Float32Array(n);
  const movedX = new Float32Array(n);
  const movedZ = new Float32Array(n);
  const stir = new Float32Array(n);
  // Where sea waves are made: how much of their push each cell gets, the way
  // and the length they had when that was worked out, until when what runs
  // against them is soaked up, and how far along each train is.
  const maker = new Float32Array(n);
  const sea = {
    x: 0,
    z: 0,
    length: 0,
    found: 0,
    until: 0,
    phases: trains.map(() => 0),
  };
  const still = { x: 0, z: 0 };
  const pushX = new Float32Array(n);
  const pushZ = new Float32Array(n);

  // The splats read the surface from coarse nets of control points: its
  // height, how stirred it is, and how white. Control point 1 lies on the
  // lower bound and the second to last on the upper bound.
  function createNet(size) {
    const stepX = (bounds.max.x - bounds.min.x) / (size - 3);
    const stepZ = (bounds.max.y - bounds.min.y) / (size - 3);
    const cells = new Int32Array(free.length);
    free.forEach((c, k) => {
      const i = c % nx;
      const x = minX + (i + 0.5) * cell;
      const z = minZ + ((c - i) / nx + 0.5) * cell;
      cells[k] =
        Math.round(1 + (x - bounds.min.x) / stepX) +
        size * Math.round(1 + (z - bounds.min.y) / stepZ);
    });
    return {
      size,
      x: bounds.min.x,
      z: bounds.min.y,
      stepX,
      stepZ,
      cells,
      values: new Float32Array(size * size),
      weight: new Float32Array(size * size),
    };
  }
  const free = [];
  for (let c = 0; c < n; c++) if (!solid[c]) free.push(c);
  const heights = createNet(netSize);
  const churned = createNet(churnSize);
  const whitened = createNet(netSize);
  const drifted = [createNet(churnSize), createNet(churnSize)];
  const local = new Float32Array(netSize * netSize);
  let time = 0;
  let i0 = 1;
  let i1 = nx - 2;
  let j0 = 1;
  let j1 = nz - 2;
  let deepest = 0;
  // Carry the velocities along with the flow.
  function advect(dt) {
    const k = dt / cell;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1 + 1; i++) {
        const f = i + j * stride;
        flowU[f] = 0;
        if (!freeU[f]) continue;
        const c = f - j;
        const along = u[f];
        const across = 0.25 * (w[c - 1] + w[c] + w[c - 1 + nx] + w[c + nx]);
        if (along === 0 && across === 0) continue;
        const px = Math.min(nx - 1, Math.max(1, i - along * k));
        const pz = Math.min(nz - 2, Math.max(1, j - across * k));
        const xi = Math.floor(px);
        const zi = Math.floor(pz);
        const tx = px - xi;
        const tz = pz - zi;
        const a = xi + zi * stride;
        flowU[f] =
          (u[a] * (1 - tx) + u[a + 1] * tx) * (1 - tz) +
          (u[a + stride] * (1 - tx) + u[a + stride + 1] * tx) * tz;
      }
    for (let j = j0; j <= j1 + 1; j++)
      for (let i = i0; i <= i1; i++) {
        const f = i + j * nx;
        flowW[f] = 0;
        if (!freeW[f]) continue;
        const a0 = f + j;
        const across = w[f];
        const along =
          0.25 * (u[a0 - stride] + u[a0 - stride + 1] + u[a0] + u[a0 + 1]);
        if (along === 0 && across === 0) continue;
        const px = Math.min(nx - 2, Math.max(1, i - along * k));
        const pz = Math.min(nz - 1, Math.max(1, j - across * k));
        const xi = Math.floor(px);
        const zi = Math.floor(pz);
        const tx = px - xi;
        const tz = pz - zi;
        const a = xi + zi * nx;
        flowW[f] =
          (w[a] * (1 - tx) + w[a + 1] * tx) * (1 - tz) +
          (w[a + nx] * (1 - tx) + w[a + nx + 1] * tx) * tz;
      }
    // Turbulence evens out the flow, a little everywhere and a lot where a
    // wave is steep enough to break: as much in a second at any frame rate,
    // and in passes small enough that none of them swings the flow of
    // neighbouring cells past each other.
    const blend = Math.min(0.2, (viscosity * dt) / (cell * cell));
    const peak = Math.max(blend, evening * dt);
    const passes = Math.ceil(peak / 0.125);
    const breaking = (c) => {
      const s = (steep[c] - 0.3) * 2;
      return (
        (s <= 0 ? blend : blend + (peak - blend) * (s < 1 ? s : 1)) / passes
      );
    };
    let fromU = flowU;
    let fromW = flowW;
    let toU = u;
    let toW = w;
    for (let pass = 0; pass < passes; pass++) {
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1 + 1; i++) {
          const f = i + j * stride;
          const v = fromU[f];
          toU[f] =
            v !== 0 && j > j0 && j < j1 && i > i0 && i <= i1
              ? v +
                breaking(f - j) *
                  ((freeU[f - 1] ? fromU[f - 1] : v) +
                    (freeU[f + 1] ? fromU[f + 1] : v) +
                    (freeU[f - stride] ? fromU[f - stride] : v) +
                    (freeU[f + stride] ? fromU[f + stride] : v) -
                    4 * v)
              : v;
        }
      for (let j = j0; j <= j1 + 1; j++)
        for (let i = i0; i <= i1; i++) {
          const f = i + j * nx;
          const v = fromW[f];
          toW[f] =
            v !== 0 && i > i0 && i < i1 && j > j0 && j <= j1
              ? v +
                breaking(f) *
                  ((freeW[f - 1] ? fromW[f - 1] : v) +
                    (freeW[f + 1] ? fromW[f + 1] : v) +
                    (freeW[f - nx] ? fromW[f - nx] : v) +
                    (freeW[f + nx] ? fromW[f + nx] : v) -
                    4 * v)
              : v;
        }
      [fromU, toU] = [toU, fromU];
      [fromW, toW] = [toW, fromW];
    }
    if (fromU !== u) {
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1 + 1; i++) {
          const f = i + j * stride;
          u[f] = flowU[f];
        }
      for (let j = j0; j <= j1 + 1; j++)
        for (let i = i0; i <= i1; i++) {
          const f = i + j * nx;
          w[f] = flowW[f];
        }
    }
  }

  function substep(dt, ax, az) {
    const k = dt / cell;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1 + 1; i++) {
        const f = i + j * stride;
        const v = u[f];
        flowU[f] = v === 0 ? 0 : v * depth[v > 0 ? f - j - 1 : f - j];
      }
    for (let j = j0; j <= j1 + 1; j++)
      for (let i = i0; i <= i1; i++) {
        const f = i + j * nx;
        const v = w[f];
        flowW[f] = v === 0 ? 0 : v * depth[v > 0 ? f - nx : f];
      }
    // A cell cannot give away more water than it holds.
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const c = i + j * nx;
        const f = c + j;
        const out =
          k *
          (Math.max(0, flowU[f + 1]) -
            Math.min(0, flowU[f]) +
            Math.max(0, flowW[c + nx]) -
            Math.min(0, flowW[c]));
        limit[c] = out > depth[c] ? depth[c] / out : 1;
      }
    for (let j = j0; j <= j1; j++)
      for (let i = i0 + 1; i <= i1; i++) {
        const f = i + j * stride;
        const q = flowU[f];
        if (q > 0) flowU[f] = q * limit[f - j - 1];
        else if (q < 0) flowU[f] = q * limit[f - j];
      }
    for (let j = j0 + 1; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const f = i + j * nx;
        const q = flowW[f];
        if (q > 0) flowW[f] = q * limit[f - nx];
        else if (q < 0) flowW[f] = q * limit[f];
      }
    // Nor can it take more than fits under the rim. What is held back there
    // loses its speed, as water does that runs against a lid.
    if (lidded) {
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const c = i + j * nx;
          const f = c + j;
          const into =
            k *
            (Math.max(0, flowU[f]) -
              Math.min(0, flowU[f + 1]) +
              Math.max(0, flowW[c]) -
              Math.min(0, flowW[c + nx]));
          const space = Math.max(0, rim - floor[c] - depth[c]);
          limit[c] = into > space ? space / into : 1;
        }
      for (let j = j0; j <= j1; j++)
        for (let i = i0 + 1; i <= i1; i++) {
          const f = i + j * stride;
          const q = flowU[f];
          const held = q > 0 ? limit[f - j] : q < 0 ? limit[f - j - 1] : 1;
          if (held < 1) {
            flowU[f] = q * held;
            u[f] *= held;
          }
        }
      for (let j = j0 + 1; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const f = i + j * nx;
          const q = flowW[f];
          const held = q > 0 ? limit[f] : q < 0 ? limit[f - nx] : 1;
          if (held < 1) {
            flowW[f] = q * held;
            w[f] *= held;
          }
        }
    }
    let a = nx;
    let b = -1;
    let c0 = nz;
    let c1 = -1;
    deepest = 0;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const c = i + j * nx;
        if (solid[c]) continue;
        const f = c + j;
        const h =
          depth[c] - k * (flowU[f + 1] - flowU[f] + flowW[c + nx] - flowW[c]);
        depth[c] = h > 0 ? h : 0;
        if (h > dry) {
          if (i < a) a = i;
          if (i > b) b = i;
          if (j < c0) c0 = j;
          if (j > c1) c1 = j;
          if (h > deepest) deepest = h;
        }
      }

    const cap = (0.5 * cell) / dt;
    const slope = (gravity * dt) / cell;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1 + 1; i++) {
        const f = i + j * stride;
        if (!freeU[f]) continue;
        const r = f - j;
        const l = r - 1;
        const hl = depth[l];
        const hr = depth[r];
        const el = floor[l] + hl;
        const er = floor[r] + hr;
        if (
          (hl <= dry && floor[l] + pin >= er) ||
          (hr <= dry && floor[r] + pin >= el)
        ) {
          u[f] = 0;
          continue;
        }
        let v = u[f] + ax * dt - slope * (er - el);
        v /=
          1 +
          dt * (0.25 + (0.02 * Math.abs(v)) / ((hl > hr ? hl : hr) + 0.002));
        u[f] = v > cap ? cap : v < -cap ? -cap : v;
      }
    for (let j = j0; j <= j1 + 1; j++)
      for (let i = i0; i <= i1; i++) {
        const f = i + j * nx;
        if (!freeW[f]) continue;
        const l = f - nx;
        const hl = depth[l];
        const hr = depth[f];
        const el = floor[l] + hl;
        const er = floor[f] + hr;
        if (
          (hl <= dry && floor[l] + pin >= er) ||
          (hr <= dry && floor[f] + pin >= el)
        ) {
          w[f] = 0;
          continue;
        }
        let v = w[f] + az * dt - slope * (er - el);
        v /=
          1 +
          dt * (0.25 + (0.02 * Math.abs(v)) / ((hl > hr ? hl : hr) + 0.002));
        w[f] = v > cap ? cap : v < -cap ? -cap : v;
      }
    fit(a, b, c0, c1);
  }

  // Sea waves roll in the way of (x, z), as hard as that vector is long, up
  // to 1. They are made in a strip along the walls they come from, about one
  // wave wide, and run on from there by themselves. What runs the other way,
  // such as what the far walls throw back, is soaked up, so that the sea
  // keeps its way: while they roll, and for a while after (x, z) has become
  // (0, 0), so that the water comes to rest.
  function roll(dt, { x, z, length = sea.length || 0.45 * shortSide }) {
    const strength = Math.min(1, Math.hypot(x, z));
    if (strength > 0) sea.until = time + lull;
    else if (!(time < sea.until)) return;
    let sum = 0;
    let level = 0;
    let wet = 0;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const c = i + j * nx;
        const h = depth[c];
        if (h > dry) {
          sum += h;
          level += floor[c] + h;
          wet++;
        }
      }
    if (wet === 0) return;
    const mean = sum / wet;
    level /= wet;
    pushX.fill(0);
    pushZ.fill(0);
    if (strength > 0) {
      const dx = x / Math.hypot(x, z);
      const dz = z / Math.hypot(x, z);
      // Thin water carries short waves only.
      const long = Math.min(length, 25 * mean);
      if (dx * sea.x + dz * sea.z < 0.996 || time - sea.found > 0.5) {
        // They run another way now, or the water may lie elsewhere: find the
        // strip again. A cell lies in it if a wall, or dry ground, is near on
        // the side that they come from.
        sea.x = dx;
        sea.z = dz;
        sea.length = length;
        sea.found = time;
        const steps = Math.ceil(long / cell);
        for (let j = j0; j <= j1; j++)
          for (let i = i0; i <= i1; i++) {
            const c = i + j * nx;
            maker[c] = 0;
            if (solid[c] || depth[c] <= dry) continue;
            let far = steps;
            for (let s = 1; s < steps; s++) {
              const a = Math.round(i - dx * s) + Math.round(j - dz * s) * nx;
              if (a < 0 || a >= n || solid[a] || depth[a] <= dry) {
                far = s;
                break;
              }
            }
            maker[c] = Math.cos((0.5 * Math.PI * far) / steps) ** 2;
          }
      }
      // Every train runs as fast as a wave does on water this deep, and
      // pushes in step with itself: harder the longer it is, so that small
      // waters get small waves, and less where the water is thin, which
      // would be flung away.
      const speed = Math.sqrt(gravity * mean);
      const thin = 0.1 * long;
      trains.forEach(({ length: part, turn, share }, t) => {
        const k = (2 * Math.PI) / (long * part);
        sea.phases[t] = (sea.phases[t] + k * speed * dt) % (2 * Math.PI);
        const tx = dx * Math.cos(turn) - dz * Math.sin(turn);
        const tz = dz * Math.cos(turn) + dx * Math.sin(turn);
        const push = 3 * long * strength * share * dt;
        for (let j = j0; j <= j1; j++)
          for (let i = i0; i <= i1; i++) {
            const c = i + j * nx;
            if (maker[c] === 0) continue;
            const px = minX + (i + 0.5) * cell;
            const pz = minZ + (j + 0.5) * cell;
            // Along its crests a train is taller here and lower there, and
            // early here and late there, so that no crest is a straight bar,
            // and that wanders along them, so that none breaks in one place.
            const side = pz * tx - px * tz;
            const tall = 1 + 0.4 * Math.sin(1.3 * side - 1.6 * time + 1.7 * t);
            const late = 0.7 * Math.sin(1.9 * side + 1.1 * time + 2 * t);
            const now =
              push *
              maker[c] *
              tall *
              Math.min(1, depth[c] / thin) *
              Math.sin(k * (px * tx + pz * tz) - sea.phases[t] + late);
            pushX[c] += now * tx;
            pushZ[c] += now * tz;
          }
      });
    }
    for (let j = j0; j <= j1; j++)
      for (let i = i0 + 1; i <= i1; i++) {
        const f = i + j * stride;
        const c = f - j;
        if (freeU[f] && Math.max(depth[c - 1], depth[c]) > dry)
          u[f] += 0.5 * (pushX[c - 1] + pushX[c]);
      }
    for (let j = j0 + 1; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const f = i + j * nx;
        if (freeW[f] && Math.max(depth[f - nx], depth[f]) > dry)
          w[f] += 0.5 * (pushZ[f - nx] + pushZ[f]);
      }
    // A wave that runs their way flows forward under its crests and back
    // under its troughs. Drawing the flow along their way towards that leaves
    // such a wave alone and takes the others away.
    const soaked = 0.5 * soak * dt * Math.min(1, sea.until - time);
    const own = (h, surface) =>
      (surface - level) *
      Math.sqrt(gravity / Math.max(h, 0.05)) *
      Math.min(1, h / 0.05);
    for (let j = j0; j <= j1; j++)
      for (let i = i0 + 1; i <= i1; i++) {
        const f = i + j * stride;
        const r = f - j;
        const l = r - 1;
        flowU[f] = 0;
        if (!freeU[f] || depth[l] <= dry || depth[r] <= dry) continue;
        const h = 0.5 * (depth[l] + depth[r]);
        const across = 0.25 * (w[l] + w[r] + w[l + nx] + w[r + nx]);
        flowU[f] =
          soaked *
          sea.x *
          (own(h, 0.5 * (floor[l] + floor[r]) + h) -
            u[f] * sea.x -
            across * sea.z);
      }
    for (let j = j0 + 1; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const f = i + j * nx;
        const l = f - nx;
        flowW[f] = 0;
        if (!freeW[f] || depth[l] <= dry || depth[f] <= dry) continue;
        const h = 0.5 * (depth[l] + depth[f]);
        const a = f + j;
        const across =
          0.25 * (u[a - stride] + u[a - stride + 1] + u[a] + u[a + 1]);
        flowW[f] =
          soaked *
          sea.z *
          (own(h, 0.5 * (floor[l] + floor[f]) + h) -
            across * sea.x -
            w[f] * sea.z);
      }
    for (let j = j0; j <= j1; j++)
      for (let i = i0 + 1; i <= i1; i++) {
        const f = i + j * stride;
        u[f] += flowU[f];
      }
    for (let j = j0 + 1; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const f = i + j * nx;
        w[f] += flowW[f];
      }
  }

  function fit(a, b, c0, c1) {
    if (b < a) {
      i0 = j0 = 1;
      i1 = j1 = 0;
      return;
    }
    i0 = Math.max(1, a - 2);
    i1 = Math.min(nx - 2, b + 2);
    j0 = Math.max(1, c0 - 2);
    j1 = Math.min(nz - 2, c1 + 2);
  }

  function fitAll() {
    let a = nx;
    let b = -1;
    let c0 = nz;
    let c1 = -1;
    deepest = 0;
    for (let c = 0; c < n; c++) {
      if (depth[c] <= dry) continue;
      const i = c % nx;
      const j = (c - i) / nx;
      a = Math.min(a, i);
      b = Math.max(b, i);
      c0 = Math.min(c0, j);
      c1 = Math.max(c1, j);
      deepest = Math.max(deepest, depth[c]);
    }
    fit(a, b, c0, c1);
  }

  // White water and small ripples come from where the surface moves fast.
  function churn(dt) {
    const fade = Math.exp(-dt / 1.4);
    const calm = Math.exp(-dt / 2.5);
    // White water drifts with the flow, and so does the place it came from,
    // which its pattern is drawn by.
    const k = dt / cell;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const c = i + j * nx;
        carried[c] = movedX[c] = movedZ[c] = 0;
        if (solid[c] || depth[c] <= dry) continue;
        const f = c + j;
        const vx = 0.5 * (u[f] + u[f + 1]);
        const vz = 0.5 * (w[c] + w[c + nx]);
        const px = Math.min(i1, Math.max(i0, i - vx * k));
        const pz = Math.min(j1, Math.max(j0, j - vz * k));
        const xi = Math.min(i1 - 1, Math.floor(px));
        const zi = Math.min(j1 - 1, Math.floor(pz));
        const tx = px - xi;
        const tz = pz - zi;
        const a = xi + zi * nx;
        const w00 = (1 - tx) * (1 - tz);
        const w10 = tx * (1 - tz);
        const w01 = (1 - tx) * tz;
        const w11 = tx * tz;
        carried[c] =
          white[a] * w00 +
          white[a + 1] * w10 +
          white[a + nx] * w01 +
          white[a + nx + 1] * w11;
        movedX[c] =
          driftX[a] * w00 +
          driftX[a + 1] * w10 +
          driftX[a + nx] * w01 +
          driftX[a + nx + 1] * w11 -
          vx * dt;
        movedZ[c] =
          driftZ[a] * w00 +
          driftZ[a + 1] * w10 +
          driftZ[a + nx] * w01 +
          driftZ[a + nx + 1] * w11 -
          vz * dt;
      }
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const c = i + j * nx;
        if (solid[c]) continue;
        const h = depth[c];
        if (h <= dry) {
          white[c] = stir[c] = steep[c] = driftX[c] = driftZ[c] = 0;
          continue;
        }
        const f = c + j;
        const speed = Math.hypot(u[f] + u[f + 1], w[c] + w[c + nx]) / 2;
        const rise = (h - before[c]) / dt;
        const e = floor[c] + h;
        const xl = depth[c - 1] > dry ? floor[c - 1] + depth[c - 1] : e;
        const xr = depth[c + 1] > dry ? floor[c + 1] + depth[c + 1] : e;
        const zl = depth[c - nx] > dry ? floor[c - nx] + depth[c - nx] : e;
        const zr = depth[c + nx] > dry ? floor[c + nx] + depth[c + nx] : e;
        const tilt = Math.hypot(xr - xl, zr - zl) / (2 * cell);
        steep[c] = tilt;
        // A front taller than a hand breaks.
        const step = tilt * 3 * cell;
        const breaking = Math.max(0, step - 0.1) * speed;
        // One that runs over the water, as that of a sea wave does, sweeps
        // past faster than the water under it flows, and takes in air all
        // the way, also when it is lower.
        const rolled =
          rise > 0 ? Math.max(0, step - 0.06) * Math.min(3, rise / tilt) : 0;
        // So does a steep face that moves fast, and water that slams
        // upwards. The air they take in shows as white for a while.
        const whipped =
          20 * Math.max(breaking, rolled) +
          3 * Math.max(0, tilt - 0.6) * speed +
          0.8 * Math.max(0, rise - 1.8);
        // Dense white water collapses in a few tenths of a second. What is
        // left of it lingers as streaks.
        // Above 1 it tells how hard the water is being beaten.
        const left = carried[c] * (h < 0.02 ? fade * fade : fade);
        white[c] = Math.min(2, left / (1 + 3 * dt * left) + dt * whipped);
        // White water keeps its pattern. Clear water forgets where it came
        // from, so that the next pattern does not start stretched.
        const keep = Math.exp(
          -dt * (0.15 + 2.5 * Math.max(0, 1 - 4 * white[c])),
        );
        driftX[c] = Math.max(-1, Math.min(1, movedX[c] * keep));
        driftZ[c] = Math.max(-1, Math.min(1, movedZ[c] * keep));
        // Hard motion roughens the water at once, gentle motion over half a
        // second, and it is slow to settle.
        const rough = Math.min(1, 0.6 * speed + 0.35 * tilt);
        const quick = dt * (1.5 + 40 * rough * rough);
        stir[c] = Math.max(
          stir[c] * calm,
          Math.min(rough, (stir[c] + quick * rough) / (1 + quick)),
        );
      }
  }

  // The height of the surface as the splats draw it from the net. It is
  // smoother than the water: a sharp peak stands lower there.
  function drawn(x, z) {
    const { size, stepX, stepZ, values } = heights;
    const tx = Math.min(size - 2, Math.max(1, (x - bounds.min.x) / stepX + 1));
    const tz = Math.min(size - 2, Math.max(1, (z - bounds.min.y) / stepZ + 1));
    const i = Math.min(size - 3, Math.floor(tx));
    const j = Math.min(size - 3, Math.floor(tz));
    const weights = (t) => [
      (1 - t) ** 3 / 6,
      (3 * t ** 3 - 6 * t * t + 4) / 6,
      (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6,
      t ** 3 / 6,
    ];
    const wx = weights(tx - i);
    const wz = weights(tz - j);
    let sum = 0;
    for (let b = 0; b < 4; b++)
      for (let a = 0; a < 4; a++)
        sum += values[i - 1 + a + size * (j - 1 + b)] * wx[a] * wz[b];
    return sum;
  }

  // Give every control point the mean of the cells around it, then let the
  // points that had no cell take the values of their neighbours.
  function settle({ size, values, weight }) {
    for (let k = 0; k < values.length; k++)
      if (weight[k] > 0) values[k] /= weight[k];
    for (let left = true; left; ) {
      left = false;
      let progress = false;
      for (let k = 0; k < values.length; k++) {
        if (weight[k] !== 0) continue;
        const i = k % size;
        let sum = 0;
        let found = 0;
        for (const near of [
          i > 0 ? k - 1 : -1,
          i < size - 1 ? k + 1 : -1,
          k - size,
          k + size,
        ])
          if (weight[near] > 0) {
            sum += values[near];
            found++;
          }
        if (found) {
          values[k] = sum / found;
          weight[k] = -1;
          progress = true;
        } else left = true;
      }
      for (let k = 0; k < values.length; k++) if (weight[k] < 0) weight[k] = 1;
      if (!progress) break;
    }
  }

  function describe() {
    // The water level near each control point, also where the point is dry.
    const { values, weight, cells } = heights;
    values.fill(0);
    weight.fill(0);
    for (let k = 0; k < free.length; k++) {
      const c = free[k];
      if (depth[c] <= dry) continue;
      values[cells[k]] += floor[c] + depth[c];
      weight[cells[k]]++;
    }
    settle(heights);
    local.set(values);
    const wet = weight.some((value) => value > 0);
    // Dry ground counts as a surface just below it. Under a level that lies
    // higher, that keeps the surface flat up to the shoreline.
    values.fill(0);
    weight.fill(0);
    for (let k = 0; k < free.length; k++) {
      const c = free[k];
      const h = depth[c];
      const below = floor[c] - 0.005;
      values[cells[k]] +=
        h > dry ? floor[c] + h : wet ? Math.min(local[cells[k]], below) : below;
      weight[cells[k]]++;
    }
    settle(heights);
    churned.values.fill(0);
    churned.weight.fill(0);
    whitened.values.fill(0);
    whitened.weight.fill(0);
    for (let k = 0; k < free.length; k++) {
      const c = free[k];
      const at = churned.cells[k];
      churned.values[at] += stir[c];
      churned.weight[at]++;
      whitened.values[whitened.cells[k]] += white[c];
      whitened.weight[whitened.cells[k]]++;
    }
    settle(churned);
    settle(whitened);
    // The drift of the white water, not of the clear water next to it.
    const [alongX, alongZ] = drifted;
    alongX.values.fill(0);
    alongX.weight.fill(0);
    alongZ.values.fill(0);
    alongZ.weight.fill(0);
    for (let k = 0; k < free.length; k++) {
      const c = free[k];
      const at = alongX.cells[k];
      const share = white[c] + 0.02;
      alongX.values[at] += share * driftX[c];
      alongX.weight[at] += share;
      alongZ.values[at] += share * driftZ[c];
      alongZ.weight[at] += share;
    }
    settle(alongX);
    settle(alongZ);
  }

  function reset() {
    depth.set(rest);
    u.fill(0);
    w.fill(0);
    white.fill(0);
    sea.x = sea.z = sea.length = sea.found = sea.until = 0;
    sea.phases.fill(0);
    driftX.fill(0);
    driftZ.fill(0);
    stir.fill(0);
    steep.fill(0);
    time = 0;
    fitAll();
    describe();
  }
  reset();

  return {
    grid: { nx, nz, cell, minX, minZ },
    heights,
    churned,
    whitened,
    drifted,
    walls: { segments: walls.segments, bends: walls.bends },
    distance,
    bed: bedAt,
    surfaceHeight: drawn,
    velocityAt(x, z, target) {
      // The two velocity grids are offset by half a cell from each other.
      const gx = (x - minX) / cell;
      const gz = (z - minZ) / cell;
      return target.set(
        sampleFace(u, stride, gx, gz - 0.5),
        sampleFace(w, nx, gx - 0.5, gz),
      );
    },
    // Add water around (x, z), as a floating thing does that sinks in, or
    // take it away, as one does that rises: volume of it, spread over
    // radius, most of it in the middle.
    displace(x, z, radius, volume) {
      if (volume === 0) return;
      const a = Math.max(i0, Math.floor((x - radius - minX) / cell));
      const b = Math.min(i1, Math.floor((x + radius - minX) / cell));
      const c0 = Math.max(j0, Math.floor((z - radius - minZ) / cell));
      const c1 = Math.min(j1, Math.floor((z + radius - minZ) / cell));
      const weigh = (i, j) => {
        if (depth[i + j * nx] <= dry) return 0;
        const dx = minX + (i + 0.5) * cell - x;
        const dz = minZ + (j + 0.5) * cell - z;
        return Math.max(0, 1 - (dx * dx + dz * dz) / (radius * radius)) ** 2;
      };
      let sum = 0;
      for (let j = c0; j <= c1; j++)
        for (let i = a; i <= b; i++) sum += weigh(i, j);
      if (sum === 0) return;
      const share = volume / (sum * cell * cell);
      for (let j = c0; j <= c1; j++)
        for (let i = a; i <= b; i++) {
          const c = i + j * nx;
          depth[c] = Math.max(0, depth[c] + share * weigh(i, j));
        }
    },
    rim,
    gravity,
    get time() {
      return time;
    },
    // For a moving tank, pass the opposite of its acceleration in local XZ.
    // To sustain waves, pass e.g. { swell: { x: 0.8, z: 0, length: 1.2 } }
    // each step. The vector sets direction and strength (up to 1). Omit
    // length to choose a crest spacing that fits the water.
    step(seconds, acceleration, { swell } = {}) {
      if (!(seconds > 0)) return;
      time += seconds;
      if (i1 >= i0) {
        const ax = acceleration?.x ?? 0;
        const az = acceleration?.z ?? 0;
        before.set(depth);
        if (swell || time < sea.until) roll(seconds, swell ?? still);
        advect(seconds);
        const steps = Math.ceil(
          (seconds * Math.sqrt(gravity * (deepest + 0.02))) / (0.5 * cell),
        );
        for (let s = 0; s < steps && i1 >= i0; s++)
          substep(seconds / steps, ax, az);
        churn(seconds);
      }
      describe();
    },
    reset,
    // The amount of water, for checking that none is lost.
    get volume() {
      let sum = 0;
      for (let c = 0; c < n; c++) sum += depth[c];
      return sum * cell * cell;
    },
  };
}
