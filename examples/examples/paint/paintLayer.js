import { SplatModifier } from "gaussian-splat-lite";
import { DataTexture } from "three";
import * as N from "three/tsl";

export function createPaintLayer(mesh, cellSize) {
  const width = Math.ceil(Math.sqrt(mesh.numSplats));
  const height = Math.ceil(mesh.numSplats / width);
  const pixels = new Uint8ClampedArray(width * height * 4);
  const texture = new DataTexture(new Uint8Array(pixels.buffer), width, height);
  texture.needsUpdate = true;

  const modifier = new SplatModifier({
    tsl({ color, storageIndex }) {
      const uv = N.ivec2(
        storageIndex.mod(width),
        storageIndex.div(N.uint(width)),
      );
      const paint = N.textureLoad(texture, uv).toVar();
      // RGB stores the accumulated paint premultiplied by its coverage.
      color.rgb.assign(color.rgb.mul(paint.a.oneMinus()).add(paint.rgb));
    },
  });

  const centers = new Float32Array(mesh.numSplats * 3);
  const cells = new Map();
  const cell = (value) => Math.floor(value / cellSize);
  const key = (x, y, z) => `${x},${y},${z}`;
  mesh.forEachSplat(
    ({ center, storageIndex }) => {
      center.applyMatrix4(mesh.matrixWorld).toArray(centers, storageIndex * 3);
      const id = key(cell(center.x), cell(center.y), cell(center.z));
      let bucket = cells.get(id);
      if (!bucket) {
        bucket = [];
        cells.set(id, bucket);
      }
      bucket.push(storageIndex);
    },
    { color: false, opacity: false, scales: false, quaternion: false },
  );

  function refresh() {
    texture.needsUpdate = true;
    modifier.invalidate();
  }

  return {
    modifier,
    stamp(point, radius, color, strength) {
      const keep = 1 - strength;
      const weight = strength * 255;
      const r = color.r * weight;
      const g = color.g * weight;
      const b = color.b * weight;
      let painted = false;
      for (let z = cell(point.z - radius); z <= cell(point.z + radius); z++) {
        for (let y = cell(point.y - radius); y <= cell(point.y + radius); y++) {
          for (
            let x = cell(point.x - radius);
            x <= cell(point.x + radius);
            x++
          ) {
            const bucket = cells.get(key(x, y, z));
            if (!bucket) continue;
            for (const index of bucket) {
              const i = index * 3;
              const dx = centers[i] - point.x;
              const dy = centers[i + 1] - point.y;
              const dz = centers[i + 2] - point.z;
              if (dx * dx + dy * dy + dz * dz > radius * radius) continue;
              const p = index * 4;
              pixels[p] = r + pixels[p] * keep;
              pixels[p + 1] = g + pixels[p + 1] * keep;
              pixels[p + 2] = b + pixels[p + 2] * keep;
              pixels[p + 3] = weight + pixels[p + 3] * keep;
              painted = true;
            }
          }
        }
      }
      if (painted) refresh();
    },
    clear() {
      pixels.fill(0);
      refresh();
    },
    dispose() {
      texture.dispose();
    },
  };
}
