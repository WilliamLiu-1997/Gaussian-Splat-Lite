import {
  DataTexture,
  FloatType,
  MathUtils,
  Matrix3,
  RGBAFormat,
  Vector3,
} from "three";

const byte = (value) => Math.round(MathUtils.clamp(value, 0, 1) * 255);
const packColor = (r, g, b) => byte(r) + 256 * byte(g) + 65536 * byte(b);

export function modelCenter(mesh) {
  const mean = new Vector3();
  mesh.splats.forEachCenter((_index, x, y, z) => {
    mean.x += x;
    mean.y += y;
    mean.z += z;
  });
  return mean.divideScalar(mesh.numSplats);
}

export function buildPairs(from, to, means) {
  const small = from.numSplats <= to.numSplats ? 0 : 1;
  const large = 1 - small;
  const meshes = [from, to];
  const count = meshes[large].numSplats;
  const paired = meshes[small].numSplats;
  const width = Math.ceil(Math.sqrt(count));
  const height = Math.ceil(count / width);
  const data = new Float32Array(width * height * 4);
  const distancesSq = new Float32Array(count);
  let radiusSq = 0;
  let p95RadiusSq = 0;

  function visit(side, callback) {
    const mesh = meshes[side];
    const basis = new Matrix3().setFromMatrix4(mesh.matrixWorld);
    const distances = distancesSq.subarray(0, mesh.numSplats);
    mesh.forEachSplat(
      ({ center: point, color, storageIndex }) => {
        point.sub(means[side]).applyMatrix3(basis);
        distances[storageIndex] = point.lengthSq();
        callback(4 * storageIndex, point, color);
      },
      { scales: false, quaternion: false, opacity: false },
    );
    distances.sort();
    radiusSq = Math.max(radiusSq, distances[distances.length - 1]);
    const rank = Math.ceil(0.95 * distances.length);
    p95RadiusSq = Math.max(p95RadiusSq, distances[rank - 1]);
  }

  visit(small, (offset, point, color) => {
    point.toArray(data, offset);
    data[offset + 3] = packColor(color.r, color.g, color.b);
  });
  // Repeat the smaller endpoint for surplus splats, including ratios above 2:1.
  for (let filled = paired; filled < count; filled *= 2) {
    data.copyWithin(4 * filled, 0, 4 * Math.min(filled, count - filled));
  }
  const sign = small === 0 ? 1 : -1;
  visit(large, (offset, point, color) => {
    data[offset] = sign * (point.x - data[offset]);
    data[offset + 1] = sign * (point.y - data[offset + 1]);
    data[offset + 2] = sign * (point.z - data[offset + 2]);
    const rgb = data[offset + 3];
    data[offset + 3] = packColor(
      ((rgb & 255) / 255 + color.r) * 0.5,
      (((rgb >> 8) & 255) / 255 + color.g) * 0.5,
      ((rgb >> 16) / 255 + color.b) * 0.5,
    );
  });

  const texture = new DataTexture(data, width, height, RGBAFormat, FloatType);
  texture.needsUpdate = true;
  return {
    texture,
    width,
    paired,
    scale: Math.sqrt(radiusSq) / 10 || 1,
    particleScale: Math.sqrt(p95RadiusSq) / 10 || 1,
  };
}
