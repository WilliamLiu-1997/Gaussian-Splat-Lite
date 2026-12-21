// Native Splat projection uses the unjittered matrix for its compute cache.
const projections = new WeakMap();
export const getUnjitteredProjection = (camera) => projections.get(camera);
export function jitterProjection(camera, base, [x, y], width, height) {
  base.copy(camera.projectionMatrix);
  projections.set(camera, base);
  const elements = camera.projectionMatrix.elements;
  for (let column = 0; column < 16; column += 4) {
    elements[column] -= ((2 * x) / width) * elements[column + 3];
    elements[column + 1] += ((2 * y) / height) * elements[column + 3];
  }
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}
export function restoreProjection(camera, base) {
  projections.delete(camera);
  camera.projectionMatrix.copy(base);
  camera.projectionMatrixInverse.copy(base).invert();
}
