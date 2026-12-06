import { vec3 } from "three/tsl";

// Leave curvature along the sides even at the narrowest opening.
export const maxCornerFill = 0.8;

export function cornerFill(width) {
  return maxCornerFill * (1 - width ** 4);
}

// The two horizontal radii shrink together; the vertical radius is unchanged.
export function scaleHorizontal(offset, width) {
  offset.x *= width;
  offset.z *= width;
  return offset;
}

export function scaleHorizontalNode(offset, width) {
  return offset.mul(vec3(width, 1, width));
}
