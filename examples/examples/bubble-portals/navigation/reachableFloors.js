import { MathUtils, Vector3 } from "three";
import {
  baseWalkSpeed,
  crouchDrop,
  gravity,
  jumpHeight,
  substepRate,
} from "../walk/walker.js";

const { randFloat } = MathUtils;

// Bound both directions of the jump. The uphill flight is shortest, while
// the downhill flight needs the most overhead clearance at the same position.
function clearJump(grid, body, from, to) {
  const g = gravity * body.metre;
  const launch = Math.sqrt(2 * gravity * jumpHeight) * body.metre;
  const dy = to.y - from.y;
  const rise = Math.abs(dy);
  // Gravity is applied before each movement substep.
  const slowestLaunch = launch - g / (2 * substepRate);
  const fallSq = slowestLaunch ** 2 - 2 * g * rise;
  if (fallSq <= 0) return false;
  const shortest = (slowestLaunch + Math.sqrt(fallSq)) / g;
  const longest = (launch + Math.sqrt(launch ** 2 + 2 * g * rise)) / g;
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const distance = Math.hypot(dx, dz);
  if (distance > baseWalkSpeed * body.metre * shortest) return false;

  // Height along a ballistic arc is linear interpolation plus g*T²/2 * u*(1-u).
  const lower = 0.5 * g * shortest ** 2;
  const upper = 0.5 * g * longest ** 2;
  const apex = (1 + dy / upper) / 2;
  const height = (u, bend) => from.y + u * (dy + bend * (1 - u));
  const steps = Math.ceil(distance / body.radius);
  const halfWidth =
    body.radius + Math.max(Math.abs(dx), Math.abs(dz)) / (2 * steps);
  let previous = from.y;
  for (let i = 1; i <= steps; i++) {
    const u = i / steps;
    const middle = (i - 0.5) / steps;
    const feet = height(u, lower);
    const peak = height(MathUtils.clamp(apex, (i - 1) / steps, u), upper);
    if (
      !grid.hasClearance(
        from.x + dx * middle,
        from.z + dz * middle,
        Math.min(previous, feet) + 1e-6 * body.metre,
        peak + body.bodyHeight,
        halfWidth,
      )
    )
      return false;
    previous = feet;
  }
  return true;
}

function jump(grid, body, walkable, start, angle, distance) {
  const x = start.x - Math.sin(angle) * distance;
  const z = start.z - Math.cos(angle) * distance;
  const reach = jumpHeight * body.metre;
  const y = grid.groundHeight(x, start.y + reach, z, start.y - reach);
  if (Math.abs(y - start.y) >= reach) return;
  const end = new Vector3(x, y, z);

  // Leave standing ground for the run-up and braking on either side.
  const runUp = 0.5 * body.metre;
  if (
    clearJump(grid, body, start, end) &&
    walkable.walk(start, angle + Math.PI, runUp) &&
    walkable.walk(end, angle, runUp)
  )
    return end;
}

// Each new branch starts on an already reached floor. Low passages may connect two
// branches, but only a floor where the walker can stand is offered as a portal exit.
export function* reachableFloors({ collision: grid, body, walkable, scan }) {
  const spawn = scan.position;
  const ground = walkable.floorAt(spawn.x, spawn.y, spawn.z);
  if (ground === undefined) return;
  const points = [new Vector3(spawn.x, ground, spawn.z)];
  const crouched = body.bodyHeight - crouchDrop * body.metre;
  for (let i = 0; ; i++) {
    const start = points[Math.floor(Math.random() * points.length)];
    const angle = randFloat(0, 2 * Math.PI);
    const distance = randFloat(0.5, 5) * body.metre;
    const floor =
      walkable.walk(start, angle, distance, crouched) ??
      jump(
        grid,
        body,
        walkable,
        start,
        angle,
        randFloat(0.5, 1.4) * body.metre,
      );
    if (floor) points.push(floor);
    // Grow a few branches before offering exits so open maps also get turns.
    yield i >= 6 &&
    floor &&
    walkable.floorAt(floor.x, floor.y, floor.z) !== undefined
      ? floor
      : undefined;
  }
}
