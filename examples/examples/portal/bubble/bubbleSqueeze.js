import { vec3 } from "three/tsl";

// XY stores the sideways unit direction in the XZ plane. Z is the fraction of the original width.
export function scaleSide(offset, squeeze, width = squeeze.z) {
  const delta = (offset.x * squeeze.x + offset.z * squeeze.y) * (width - 1);
  offset.x += squeeze.x * delta;
  offset.z += squeeze.y * delta;
  return offset;
}

export function scaleSideNode(offset, squeeze, width = squeeze.z) {
  const side = vec3(squeeze.x, 0, squeeze.y);
  return offset.add(side.mul(offset.dot(side).mul(width.sub(1))));
}
