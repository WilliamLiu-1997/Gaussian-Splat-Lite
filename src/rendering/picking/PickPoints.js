import * as THREE from "three";

export const SHORT_EDGE = 1024;
export const PICK_TRIALS = 256;
export const PICK_BATCH_SIZE = 128;
export const PICK_BINS = 64;

export function preparePoints(camera, points, start, uniforms) {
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
  const pixels = [];
  const end = Math.min(points.length, start + PICK_BATCH_SIZE);
  for (let index = start; index < end; index++) {
    const { x, y } = points[index];
    if (!(Math.abs(x) <= 1 && Math.abs(y) <= 1)) continue;
    const px = Math.min(width - 1, Math.floor((x + 1) * 0.5 * width));
    const py = Math.min(height - 1, Math.floor((1 - y) * 0.5 * height));
    left = Math.min(left, px);
    right = Math.max(right, px);
    top = Math.min(top, py);
    bottom = Math.max(bottom, py);
    pixels.push({ x: px, y: py, index });
  }
  if (right < 0) return null;
  const cropWidth = right - left + 1;
  const cropHeight = bottom - top + 1;
  uniforms.pickCrop.value.set(
    width / cropWidth,
    height / cropHeight,
    (width - 2 * left) / cropWidth - 1,
    1 - (height - 2 * top) / cropHeight,
  );

  // Bin along the longer crop axis so each Splat tests only nearby points.
  const horizontal = cropWidth >= cropHeight;
  const scale = PICK_BINS / Math.max(cropWidth, cropHeight);
  const origin = horizontal ? width / 2 - left : bottom + 1 - height / 2;
  uniforms.pickAxis.value.set(
    horizontal ? scale : 0,
    horizontal ? 0 : scale,
    origin * scale,
    scale,
  );
  pixels.sort(
    horizontal
      ? (a, b) => a.x - b.x || a.y - b.y
      : (a, b) => b.y - a.y || a.x - b.x,
  );
  const bins = uniforms.pickBins.value;
  let bin = 0;
  let count = 0;
  for (const pixel of pixels) {
    const x = pixel.x + 0.5 - width / 2;
    const y = height / 2 - pixel.y - 0.5;
    const previous = uniforms.pickPoints.value[count - 1];
    if (!previous || previous.x !== x || previous.y !== y) {
      const distance = horizontal ? pixel.x - left : bottom - pixel.y;
      const key = (distance + 0.5) * scale;
      while (bin <= key) bins[bin++] = count;
      uniforms.pickPoints.value[count++].set(x, y);
    }
    pixel.row = count - 1;
  }
  bins.fill(count, bin);

  // Reconstruct from linear view depth using the call-time camera and pixel centers.
  const world = camera.matrixWorld.clone();
  function pointAt(pixel, depth) {
    const w = p[15] - depth * p[11];
    const x = ((pixel.x + 0.5) * 2) / width - 1;
    const y = 1 - ((pixel.y + 0.5) * 2) / height;
    return new THREE.Vector3(
      (x * w + p[8] * depth - p[12]) / p[0],
      (y * w + p[9] * depth - p[13]) / p[5],
      -depth,
    ).applyMatrix4(world);
  }
  return { pixels, count, pointAt };
}
