import { Shape } from "three";

export const outline = new Shape();
outline.moveTo(-2.4, 0.24);
outline.bezierCurveTo(-2.44, 1.92, -2.12, 3, -1.1, 3.06);
outline.bezierCurveTo(-0.3, 3.12, 0.06, 2.26, 0.74, 2.1);
outline.bezierCurveTo(1.96, 1.82, 2.6, 1.56, 2.46, 0.58);
outline.bezierCurveTo(2.36, -0.14, 2.02, -0.28, 2.12, -1.18);
outline.bezierCurveTo(2.26, -2.36, 1.72, -2.86, 0.6, -2.86);
outline.bezierCurveTo(-0.82, -2.86, -2.28, -2.46, -2.36, -1.6);
outline.bezierCurveTo(-2.44, -0.94, -2.38, -0.42, -2.4, 0.24);

// Shape Y points towards the back of the horizontal tank (-Z).
export const perimeter = outline.getSpacedPoints(320).slice(0, -1);
export const floorY = 0.045;
export const restDepth = 0.48;
export const wallHeight = 1.4;

export function inside(x, z) {
  let hit = false;
  for (let i = 0, j = perimeter.length - 1; i < perimeter.length; j = i++) {
    const a = perimeter[i];
    const b = perimeter[j];
    if (
      a.y > -z !== b.y > -z &&
      x < a.x + ((-z - a.y) * (b.x - a.x)) / (b.y - a.y)
    )
      hit = !hit;
  }
  return hit;
}

export const thick = 1.0125;
export const bed = (x, z) => (inside(x, z) ? floorY : Number.POSITIVE_INFINITY);
