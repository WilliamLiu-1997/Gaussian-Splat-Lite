import { ImageLoader, RepeatWrapping, Texture } from "three";
import { atan, mix, smoothstep, texture, vec2, vec3 } from "three/tsl";

// CC0 atlas sources from Poly Haven:
// Rob Tuytel — https://polyhaven.com/a/floor_tiles_02 and https://polyhaven.com/a/white_plaster_02
// Sergej Majboroda — https://polyhaven.com/a/autumn_park
//
// The panorama occupies the upper half. Each repeating material below has a
// 32-texel wraparound border for filtering across the seam.
export function createStudioSurfaces() {
  const map = new Texture();
  map.wrapS = RepeatWrapping;
  const atlas = texture(map);
  const ready = new ImageLoader()
    .loadAsync(new URL("./studio-surfaces.webp", import.meta.url).href)
    .then((image) => {
      map.image = image;
      map.needsUpdate = true;
    });

  const sample = (uv, level) => atlas.sample(uv).level(level).rgb;

  function tile(uv, width, column, mean) {
    const at = uv
      .fract()
      .mul(960 / 2048)
      .add(vec2(column + 32 / 2048, 32 / 2048));
    const texels = width.mul(960).max(1);
    const color = sample(at, texels.log2().min(5));
    return mix(color, mean, smoothstep(32, 128, texels));
  }

  return {
    ready,
    dispose() {
      map.dispose();
    },
    stoneGrain(uv, seed, width) {
      // Sample only the stone interiors so the scan's joints stay out of the square tiles.
      const patch = vec2(seed, seed.mul(2).fract()).mul(2).floor();
      const at = uv
        .mul(0.16)
        .add(patch.mul(vec2(0.45, 0.25)))
        .add(vec2(0.14, 0.5));
      const stone = tile(at, width.mul(0.16), 0, vec3(0.565));
      return stone.g.sub(0.565).mul(0.52).add(1);
    },
    plaster(uv, sizes) {
      const repeat = 1.35;
      return tile(
        uv.div(repeat),
        sizes.x.max(sizes.y).div(repeat),
        0.5,
        vec3(0.555, 0.53, 0.48),
      )
        .g.mul(1.5)
        .add(0.205);
    },
    outdoors(d, spread) {
      const azimuth = atan(d.z, d.x)
        .div(2 * Math.PI)
        .add(0.5);
      const latitude = d.y
        .clamp(-1, 1)
        .asin()
        .div(2 * Math.PI)
        .add(0.75);
      const texels = spread.mul(2048 / Math.PI).div(d.xz.length().max(0.1));
      const sky = sample(
        vec2(azimuth, latitude.clamp(0.516, 0.984)),
        texels.max(1).log2().min(5),
      );
      return sky.pow(2.2).mul(vec3(2.8, 2.75, 2.65));
    },
  };
}
