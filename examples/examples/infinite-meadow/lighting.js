import {
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  RGBAFormat,
  RepeatWrapping,
} from "three";
import { mix, smoothstep, texture, vec2, vec3, vec4 } from "three/tsl";
import { meadowLight } from "../storm-meadow/light.js";
import { preset } from "./preset.js";
import { hills, size, span } from "./terrain.js";

export function createLight(data, noise, sky) {
  const pixels = Uint16Array.from(data, DataUtils.toHalfFloat);
  const map = new DataTexture(pixels, size, size, RGBAFormat, HalfFloatType);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;

  const sample = (xz) => texture(map, xz.div(span).add(0.5 / size)).level(0);
  const scale = vec2(...hills);
  function land(xz) {
    const slope = sample(xz).toVar();
    const hill = sample(xz.mul(scale)).toVar();
    const gradient = slope.gb.add(hill.gb.mul(scale));
    const normal = vec3(
      gradient.x.negate(),
      1,
      gradient.y.negate(),
    ).normalize();
    const facing = normal.dot(sky.sun);
    const lit = smoothstep(-0.12, 0.2, facing).mul(sky.direct);
    return vec4(
      slope.r.add(hill.r),
      lit,
      mix(slope.a, hill.a, 0.23),
      facing.add(0.12).mul(1.42).clamp(),
    );
  }
  return {
    ...meadowLight(preset, noise, land, sky),
    dispose: () => map.dispose(),
  };
}
