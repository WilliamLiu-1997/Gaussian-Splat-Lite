import { MathUtils, Vector3 } from "three";
import { walkerBody } from "../walk/walker.js";

const { randFloat } = MathUtils;
const goldenAngle = Math.PI * (3 - Math.sqrt(5));

// Limit the lateral semi-axis at each occupied column. The other horizontal
// semi-axis keeps the full bubble radius, including its motion envelope.
function availableWidth(grid, floor, radius, angle, bottom) {
  const { solid, cellSize: size } = grid;
  const [ox, oy, oz] = grid.gridBounds.min;
  const reach = 1.35 * radius;
  const top = floor.y + 2.75 * radius;
  const sideX = Math.cos(angle);
  const sideZ = -Math.sin(angle);
  const margin = (size * (Math.abs(sideX) + Math.abs(sideZ))) / 2;
  const x0 = Math.floor((floor.x - reach - ox) / size);
  const x1 = Math.floor((floor.x + reach - ox) / size);
  const z0 = Math.floor((floor.z - reach - oz) / size);
  const z1 = Math.floor((floor.z + reach - oz) / size);
  const y0 = Math.floor((bottom - oy) / size);
  const y1 = Math.floor((top - oy) / size);
  // Bound the rounded top and bottom over inflation, fall and landing.
  const sections = [];
  for (let iy = y0; iy <= y1; iy++) {
    const low = (oy + iy * size - floor.y) / radius;
    const high = low + size / radius;
    const cap = Math.max(0, (0.85 - high) / 0.85, (low - 1.55) / 1.2);
    sections.push(reach * reach * (1 - cap * cap));
  }
  let width = 1;
  for (let iz = z0; iz <= z1; iz++) {
    const dz = oz + (iz + 0.5) * size - floor.z;
    for (let ix = x0; ix <= x1; ix++) {
      const dx = ox + (ix + 0.5) * size - floor.x;
      const along = Math.max(0, Math.abs(dz * sideX - dx * sideZ) - margin);
      if (along >= reach) continue;
      const side = Math.max(0, Math.abs(dx * sideX + dz * sideZ) - margin);
      const alongSq = along * along;
      const sideSq = side * side;
      if (alongSq + sideSq / (width * width) >= reach * reach) continue;
      for (let iy = y0; iy <= y1; iy++) {
        const acrossSq = sections[iy - y0] - alongSq;
        if (sideSq >= width * width * acrossSq || !solid(ix, iy, iz)) continue;
        width = side / Math.sqrt(acrossSq);
        if (width === 0) return 0;
      }
    }
  }
  return width;
}

/**
 * Where a portal end can open on one map: a spot the walker can reach and stand at,
 * with room for the bubble. `nearby` and `destination` are generators that yield between
 * tries, so the caller can spread a search over frames.
 */
function createPortalPlacement({ collision: grid, walkable, scan }) {
  const { eyeHeight, position } = scan;
  const { metre, stepHeight, bodyHeight, radius } = walkerBody(eyeHeight);
  const { min, max } = grid.gridBounds;
  // Trace the approach with the same body clearance and step height as the walker.
  const { walk } = walkable;

  function opening(floor, size, angle, fitWidth) {
    const reach = size * 1.35;
    const bottom = floor.y + stepHeight;
    const top = floor.y + 2.75 * size;
    const landingReach = size * 1.13 + radius;
    let width = 1;
    if (fitWidth) {
      width = availableWidth(grid, floor, size, angle, bottom);
      if (
        width * size < radius ||
        !walk(floor, angle, landingReach) ||
        !walk(floor, angle + Math.PI, landingReach)
      )
        return;
    } else if (
      !grid.hasClearance(floor.x, floor.z, bottom, top, reach) ||
      !grid.supportsDisk(floor.x, floor.y, floor.z, landingReach, stepHeight)
    )
      return;

    const squeeze = new Vector3(Math.cos(angle), -Math.sin(angle), width);
    return { floor, size, angle, squeeze };
  }

  function* nearby(feet, yaw, first, fitWidth) {
    const start = randFloat(0, 2 * Math.PI);
    const ground = grid.groundHeight(
      feet.x,
      feet.y + stepHeight,
      feet.z,
      feet.y - 2 * metre,
    );
    if (!Number.isFinite(ground)) return;
    const origin = new Vector3(feet.x, ground, feet.z);
    let best;
    for (let i = 0; i < 64; i++) {
      yield;
      const ahead = (first || fitWidth) && i < 10;
      const angle = ahead
        ? yaw + (fitWidth && i === 0 ? 0 : randFloat(-0.36, 0.36))
        : start + i * goldenAngle;
      const narrow = i >= 24 || (ahead && i >= 4);
      const distance = fitWidth
        ? randFloat(1.8, 3) * metre
        : (narrow ? randFloat(1.55, 3) : randFloat(2.8, 4.8)) * metre;
      const floor = walk(origin, angle, distance);
      if (!floor) continue;
      const size = bodyHeight * (narrow && !fitWidth ? 0.66 : 0.78);
      const end = opening(floor, size, angle, fitWidth);
      if (!end) continue;
      if (end.squeeze.z === 1) return end;
      if (!best || end.squeeze.z > best.squeeze.z) best = end;
    }
    return best;
  }

  function* destination(entry, size, sameMap) {
    let best;
    for (let i = 0; i < 1024; i++) {
      yield;
      // Sparse scans have large unoccupied bounds. Also sample near their walkable spawn.
      const local = i >= 384;
      const x = local
        ? position.x + randFloat(-20, 20) * metre
        : randFloat(min[0], max[0]);
      const z = local
        ? position.z + randFloat(-20, 20) * metre
        : randFloat(min[2], max[2]);
      if (
        sameMap &&
        Math.hypot(x - entry.floor.x, z - entry.floor.z) < 16 * metre
      )
        continue;
      const y = grid.randomFloor(x, z, bodyHeight);
      if (y === undefined) continue;
      const floor = new Vector3(x, y, z);
      // Prefer a round exit when the destination has an open area.
      const end = opening(floor, size, entry.angle, i >= 768);
      if (!end) continue;
      if (end.squeeze.z === 1) return end;
      if (!best || end.squeeze.z > best.squeeze.z) best = end;
    }
    return best;
  }

  return { nearby, destination };
}

// An entry ahead of the walker on `from` and a landing for it on `to`. A round entry is
// tried first, then one narrowed to fit a passage.
export function* findOpenings(from, to, feet, yaw, first) {
  const entries = createPortalPlacement(from);
  const landings = to === from ? entries : createPortalPlacement(to);
  for (const fitWidth of [false, true]) {
    const entry = yield* entries.nearby(feet, yaw, first, fitWidth);
    if (!entry) continue;
    const size = entry.size * (to.scan.eyeHeight / from.scan.eyeHeight);
    const landing = yield* landings.destination(entry, size, to === from);
    if (landing) return [entry, landing];
  }
}
