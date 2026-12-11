import { Box2, Vector2 } from "three";
import {
  floorY,
  inside,
  perimeter,
  restDepth,
  wallHeight,
} from "./footprint.js";
import { createVessel } from "./vessel.js";

// A setup pairs what is drawn with the ground the water runs over. size tells
// how much room it takes.
export function createSetup() {
  return {
    object: createVessel(),
    size: 2,
    fluid: {
      bounds: new Box2().setFromPoints(
        perimeter.map((p) => new Vector2(p.x, -p.y)),
      ),
      bed: (x, z) => (inside(x, z) ? floorY : Number.POSITIVE_INFINITY),
      level: floorY + restDepth,
      // The water stays below the top of the glass.
      rim: wallHeight - 0.05,
      cell: 0.05,
    },
  };
}
