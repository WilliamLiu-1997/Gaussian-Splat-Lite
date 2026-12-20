import { grow } from "./grow.js";

// Poly Haven, CC0. Left to right in the atlas:
// Charlotte Baglioni — https://polyhaven.com/a/bark_willow_02
// https://polyhaven.com/a/forrest_ground_01 and https://polyhaven.com/a/forest_leaves_02
async function load(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Could not load maple textures.");
  const image = await createImageBitmap(await response.blob());
  const canvas = new OffscreenCanvas(image.width, image.height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(image, 0, 0);
  image.close();
  return ctx;
}

function surfaces(ctx) {
  function sample(x, size, channels) {
    const { data } = ctx.getImageData(x, 0, size, size);
    const pixels = new Uint8Array(size * size * channels);
    for (let i = 0; i < size * size; i++) {
      for (let j = 0; j < channels; j++)
        pixels[i * channels + j] = data[4 * i + j];
    }
    return pixels;
  }
  return {
    bark: sample(0, 512, 1),
    humus: sample(512, 384, 3),
    litter: sample(896, 384, 3),
  };
}

// Each shadow primitive represents a branch section or the five lobes of
// one leaf. Store its pivot, central lobe and normal once, before GSL sorting.
function casters({
  blockers,
  centers: P,
  quaternions: Q,
  scales: S,
  opacities: O,
  wood,
  branchEnd,
  ground,
}) {
  const width = 512;
  const data = new Float32Array(
    width *
      12 *
      Math.ceil(
        (blockers.length / 4 +
          (ground - branchEnd) / 5 +
          (branchEnd - wood) / 3) /
          width,
      ),
  );
  let n = 0;
  function add(x, y, z, r, dx = 0, dy = 0, dz = 0, nx = 0, ny = 0, nz = 0) {
    const k = 12 * n++;
    data[k] = x;
    data[k + 1] = y;
    data[k + 2] = z;
    data[k + 3] = r;
    data[k + 4] = dx;
    data[k + 5] = dy;
    data[k + 6] = dz;
    data[k + 8] = nx;
    data[k + 9] = ny;
    data[k + 10] = nz;
  }
  for (let k = 0; k < blockers.length; k += 4)
    add(blockers[k], blockers[k + 1], blockers[k + 2], -blockers[k + 3]);
  for (let i = wood; i < branchEnd; i += 3) {
    const a = i * 3;
    if (S[a + 1] > 0.0031) add(P[a], P[a + 1], P[a + 2], -S[a + 1] * 1.35);
  }
  function axis(i) {
    const q = 4 * i,
      x = Q[q],
      y = Q[q + 1],
      z = Q[q + 2],
      w = Q[q + 3];
    return [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)];
  }
  for (let i = branchEnd; i < ground; i++) {
    if (O[i] > 0.9) continue;
    const a = (i + 2) * 3,
      [x, y, z] = axis(i + 2),
      [u, v, w] = axis(i + 3);
    const size = S[a] / 0.284,
      offset = 0.51 * size;
    add(
      P[a],
      P[a + 1],
      P[a + 2],
      size,
      x * offset,
      y * offset,
      z * offset,
      y * w - z * v,
      z * u - x * w,
      x * v - y * u,
    );
    i += 4;
  }
  return { data, n, width };
}

self.onmessage = async () => {
  try {
    const [atlas, trees] = await Promise.all([
      load(new URL("./surfaces.webp", import.meta.url)),
      load(new URL("./forest.webp", import.meta.url)),
    ]);
    const forest = woodland(trees);
    const result = grow(surfaces(atlas));
    const { centers, scales, colors, quaternions, opacities } = result;
    const splats = { centers, scales, colors, quaternions, opacities };
    const shadow = casters(result);
    self.postMessage({ splats, shadow, forest }, [
      forest.buffer,
      shadow.data.buffer,
      ...Object.values(splats).map((a) => a.buffer),
    ]);
  } catch (error) {
    self.postMessage(error);
  }
};

// CC0 panorama assembled from Poly Haven skies and woodland.
// Sergej Majboroda — https://polyhaven.com/a/autumn_park
// Greg Zaal — https://polyhaven.com/a/kloofendal_48d_partly_cloudy
function woodland(ctx) {
  const width = 2048,
    height = 640,
    horizon = 0.8;
  const { data: dst } = ctx.getImageData(0, 0, width, height);
  for (let j = 0; j < height; j++) {
    const elevation =
      ((horizon - (j + 0.5) / height) * Math.PI * 2 * height) / width;
    const bank = 1 / (1 + elevation * elevation * 44);
    for (let i = 0; i < width; i++) {
      const a = ((i + 0.5) / width) * 2 * Math.PI;
      const p = 4 * (j * width + i);
      const r = dst[p],
        g = dst[p + 1],
        b = dst[p + 2];
      const ground = Math.min(1, Math.max(0, (-elevation + 0.012) * 18));
      const fac = 0.745 - 0.124 * ground;
      const l = 0.26 * r + 0.65 * g + 0.09 * b;
      const sky = Math.min(1, Math.max(0, (b - 109) / 75));
      const saturation = 0.806 - 0.13 * sky;
      const red = (l + (r - l) * saturation) * fac + 5 + sky * 18;
      const green = (l + (g - l) * saturation) * fac + 6 + sky * 20;
      const blue = (l + (b - l) * saturation) * fac + 7 + sky * 19;
      const tau = 0.084 + 0.263 * bank + 0.055 * Math.cos(5 * a) * bank;

      const amount = tau / (1 + tau);
      dst[p] = red + (157 - red) * amount;
      dst[p + 1] = green + (169 - green) * amount;
      dst[p + 2] = blue + (174 - blue) * amount;
      // Keep the mist fraction separate from the terrain albedo.
      dst[p + 3] = Math.round(255 * amount);
    }
  }
  return new Uint8Array(dst.buffer);
}
