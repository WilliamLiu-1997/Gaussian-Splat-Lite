import * as THREE from "three";

export const SHORT_EDGE = 1024;

// Crop in clip space so the projected Gaussian keeps its full-view pixel size.
export function preparePoints({ camera, points }, uniforms, readback) {
  const { maxSize } = readback;
  const p = camera.projectionMatrix.elements.slice();
  const aspect = Math.abs(p[5] / p[0]);
  if (!Number.isFinite(aspect) || !aspect) return null;

  const width = Math.round(SHORT_EDGE * Math.max(1, aspect));
  const height = Math.round(SHORT_EDGE * Math.max(1, 1 / aspect));
  uniforms.renderSize.value.set(width, height);

  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  const pixels = points.map(({ x, y }) => {
    if (!(Math.abs(x) <= 1 && Math.abs(y) <= 1)) return null;
    const px = Math.min(width - 1, Math.floor((x + 1) * 0.5 * width));
    const py = Math.min(height - 1, Math.floor((1 - y) * 0.5 * height));
    left = Math.min(left, px);
    right = Math.max(right, px);
    top = Math.min(top, py);
    bottom = Math.max(bottom, py);
    return { x: px, y: py };
  });
  if (right < 0) return null;
  if (right - left >= maxSize || bottom - top >= maxSize)
    throw new RangeError("Pick region exceeds the maximum texture size");

  const cropWidth = right - left + 1;
  const cropHeight = bottom - top + 1;
  const coords = readback.resize(cropWidth, cropHeight, points.length);
  uniforms.pickCrop.value.set(
    width / cropWidth,
    height / cropHeight,
    (width - 2 * left) / cropWidth - 1,
    1 - (height - 2 * top) / cropHeight,
  );
  for (let i = 0; i < pixels.length; i++) {
    const pixel = pixels[i];
    if (!pixel) continue;
    coords[2 * i] = pixel.x - left;
    coords[2 * i + 1] = pixel.y - top;
  }

  // Reconstruct from linear view depth using the call-time camera and pixel centers.
  const world = camera.matrixWorld.clone();
  return (index, depth) => {
    const pixel = pixels[index];
    if (!pixel) return null;
    const w = p[15] - depth * p[11];
    const x = ((pixel.x + 0.5) * 2) / width - 1;
    const y = 1 - ((pixel.y + 0.5) * 2) / height;
    return new THREE.Vector3(
      (x * w + p[8] * depth - p[12]) / p[0],
      (y * w + p[9] * depth - p[13]) / p[5],
      -depth,
    ).applyMatrix4(world);
  };
}
