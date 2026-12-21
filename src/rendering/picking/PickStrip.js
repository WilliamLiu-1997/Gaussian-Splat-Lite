import * as THREE from "three";

// Only the tip of each triangle runs the projection or rank calculation.
export function createPickStrip(count, firstVertex = false) {
  const geometry = new THREE.InstancedBufferGeometry();
  const positions = new Float32Array(3 * (count + 2));
  positions.set([-3, 0, -1, 3, 0, -1]);
  const indices = [];
  for (let i = 0; i < count; i++) {
    const tip = i + 2;
    positions[3 * tip + 2] = i;
    if (firstVertex) indices.push(tip, 0, 1);
    else indices.push(0, 1, tip);
  }
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}
