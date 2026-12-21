import { DataTexture, LinearFilter, RepeatWrapping } from "three";
import {
  mix,
  normalize,
  positionWorldDirection,
  smoothstep,
  sqrt,
  texture,
  vec2,
  vec3,
} from "three/tsl";

// Project the nearby treeline onto a 41 m sphere. Only the clouds are
// infinitely far away. Keep the horizon fixed when the sun moves.
export function createPanorama(forest, light) {
  const map = new DataTexture(forest, 2048, 640);
  map.wrapS = RepeatWrapping;
  map.magFilter = map.minFilter = LinearFilter;
  map.needsUpdate = true;
  const ray = positionWorldDirection;
  const p = light.origin.sub(vec3(0, -0.21, 0)),
    along = ray.dot(p);
  const t = sqrt(
    along
      .mul(along)
      .add(41 * 41)
      .sub(p.dot(p)),
  ).sub(along);
  const hit = p.add(ray.mul(t));
  const high = smoothstep(0.24, 0.7, ray.y);
  const distant = normalize(mix(hit, ray.mul(41), high));
  const turn = Math.PI * 2;
  const u = distant.x.atan(distant.z.negate()).div(turn);
  const v = distant.y
    .clamp(-1, 1)
    .asin()
    .div((-turn * 640) / 2048)
    .add(0.8);
  const grove = texture(map, vec2(u.add(1114 / 2048 - 56.4 / 360), v));
  const azimuth = light.sun.x.atan(light.sun.z.negate()).div(turn);
  const clouds = texture(map, vec2(u.add(1114 / 2048).sub(azimuth), v));
  return {
    background: light.sky(ray, mix(grove, clouds, high)),
    dispose: () => map.dispose(),
  };
}
