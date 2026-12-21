import { Vector3 } from "three";

/**
 * Walkable ground on a collision grid for a body of the walker's size (walkerBody): the
 * floor a step reaches, and straight walks that keep to such floors.
 */
export function createWalkable(grid, { stepHeight, bodyHeight, radius }) {
  // The floor within a step of `y`, with room for the body above it.
  function floorAt(x, y, z, height = bodyHeight) {
    const floor = grid.groundHeight(x, y + stepHeight, z, y - stepHeight);
    if (
      Math.abs(floor - y) <= stepHeight &&
      grid.hasClearance(x, z, floor + stepHeight, floor + height, radius)
    )
      return floor;
  }

  // Walk `length` from `start` towards `angle` (yaw; 0 is -Z) in steps of the body width.
  // Returns the end point on the floor, or undefined where a step or the clearance fails.
  function walk(start, angle, length, height = bodyHeight) {
    const steps = Math.ceil(length / (2 * radius));
    const dx = (-Math.sin(angle) * length) / steps;
    const dz = (-Math.cos(angle) * length) / steps;
    let y = start.y;
    for (let i = 1; i <= steps; i++) {
      y = floorAt(start.x + dx * i, y, start.z + dz * i, height);
      if (y === undefined) return;
    }
    return new Vector3(start.x + dx * steps, y, start.z + dz * steps);
  }

  return { floorAt, walk };
}
