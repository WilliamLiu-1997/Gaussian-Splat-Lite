import { MathUtils, Vector3 } from "three";
import { cornerFill } from "../bubble/bubbleSqueeze.js";
import { reachableFloors } from "../navigation/reachableFloors.js";

const { randFloat } = MathUtils;
const goldenAngle = Math.PI * (3 - Math.sqrt(5));

// Fit circular horizontal sections to the nearest occupied voxel at each height.
function* availableWidth(grid, floor, radius, bottom, corners) {
  const { solid, cellSize: size } = grid;
  const [ox, oy, oz] = grid.gridBounds.min;
  const reach = 1.35 * radius;
  const top = floor.y + 2.75 * radius;
  const x0 = Math.floor((floor.x - reach - ox) / size);
  const x1 = Math.floor((floor.x + reach - ox) / size);
  const z0 = Math.floor((floor.z - reach - oz) / size);
  const z1 = Math.floor((floor.z + reach - oz) / size);
  const y0 = Math.floor((bottom - oy) / size);
  const y1 = Math.floor((top - oy) / size);
  // Reserve the rounded rectangular shoulders throughout inflation and landing.
  const sections = [];
  for (let iy = y0; iy <= y1; iy++) {
    const low = (oy + iy * size - floor.y) / radius;
    const high = low + size / radius;
    const cap = Math.max(0, (0.85 - high) / 0.85, (low - 1.55) / 1.2);
    const capSq = Math.min(1, cap * cap);
    sections.push((reach * reach * (1 - capSq)) / (1 - corners * capSq));
  }
  let width = 1;
  let visited = 0;
  const centerX = Math.floor((floor.x - ox) / size);
  const centerZ = Math.floor((floor.z - oz) / size);
  for (const block of grid.occupiedBlocks(x0, x1, y0, y1, z0, z1)) {
    if (++visited % 64 === 0) yield;
    // In a solid block the nearest column limits every horizontal section.
    if (block.full) {
      block.x0 = block.x1 = MathUtils.clamp(centerX, block.x0, block.x1);
      block.z0 = block.z1 = MathUtils.clamp(centerZ, block.z0, block.z1);
    }
    for (let iz = block.z0; iz <= block.z1; iz++) {
      const dz = Math.max(
        0,
        Math.abs(oz + (iz + 0.5) * size - floor.z) - size / 2,
      );
      for (let ix = block.x0; ix <= block.x1; ix++) {
        const dx = Math.max(
          0,
          Math.abs(ox + (ix + 0.5) * size - floor.x) - size / 2,
        );
        const distanceSq = dx * dx + dz * dz;
        if (distanceSq >= (reach * width) ** 2) continue;
        for (let iy = block.y0; iy <= block.y1; iy++) {
          const sectionSq = sections[iy - y0];
          if (
            distanceSq >= width * width * sectionSq ||
            (!block.full && !solid(ix, iy, iz))
          )
            continue;
          width = Math.sqrt(distanceSq / sectionSq);
          if (width === 0) return 0;
        }
      }
    }
  }
  return width;
}

function* opening(
  { collision: grid, walkable, body },
  floor,
  size,
  angle,
  fitWidth,
) {
  const { radius, stepHeight } = body;
  const reach = size * 1.35;
  const bottom = floor.y + stepHeight;
  const top = floor.y + 2.75 * size;
  const landingReach = size * 1.13 + radius;
  let width = 1;
  if (fitWidth) {
    width = yield* availableWidth(grid, floor, size, bottom, 0);
    const minWidth = radius / size;
    if (width < 1 && width >= minWidth) {
      // The narrowest passable profile bounds every candidate's filled corners.
      width = yield* availableWidth(
        grid,
        floor,
        size,
        bottom,
        cornerFill(minWidth),
      );
    }
    if (
      width * size < radius ||
      !walkable.walk(floor, angle, landingReach) ||
      !walkable.walk(floor, angle + Math.PI, landingReach)
    )
      return;
  } else if (
    !grid.hasClearance(floor.x, floor.z, bottom, top, reach) ||
    !(yield* grid.supportsDisk(
      floor.x,
      floor.y,
      floor.z,
      landingReach,
      stepHeight,
    ))
  )
    return;

  return { floor, size, angle, squeeze: width };
}

function* nearby(map, feet, yaw, fitWidth) {
  const { collision: grid, body, walkable } = map;
  const { metre, stepHeight, bodyHeight } = body;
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
    const ahead = i < 10;
    const angle = ahead
      ? yaw + (fitWidth && i === 0 ? 0 : randFloat(-0.36, 0.36))
      : start + i * goldenAngle;
    const narrow = i >= 24 || (ahead && i >= 4);
    const distance = fitWidth
      ? randFloat(1.8, 3) * metre
      : (narrow ? randFloat(1.55, 3) : randFloat(2.8, 4.8)) * metre;
    const floor = walkable.walk(origin, angle, distance);
    if (!floor) continue;
    const size = bodyHeight * (narrow && !fitWidth ? 0.66 : 0.78);
    const end = yield* opening(map, floor, size, angle, fitWidth);
    if (!end) continue;
    if (end.squeeze === 1) return end;
    if (!best || end.squeeze > best.squeeze) best = end;
  }
  return best;
}

function* destination(map, angle, size) {
  const floors = reachableFloors(map);
  for (let i = 0; i < 1024; i++) {
    yield;
    const { value: floor, done } = floors.next();
    if (done) return;
    if (!floor) continue;
    // Try round exits first, then accept an opening that fits the passage.
    const end = yield* opening(map, floor, size, angle, i >= 24);
    if (end) return end;
  }
}

// An entry ahead of the walker on `from` and a landing for it on `to`. A round entry is
// tried first, then one narrowed to fit a passage.
export function* findOpenings(from, to, feet, yaw) {
  for (const fitWidth of [false, true]) {
    const entry = yield* nearby(from, feet, yaw, fitWidth);
    if (!entry) continue;
    const size = entry.size * (to.scan.eyeHeight / from.scan.eyeHeight);
    const landing = yield* destination(to, entry.angle, size);
    if (landing) return [entry, landing];
  }
}
