import {
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  RGBAFormat,
} from "three";
import { exp, mix, smoothstep, texture, vec2, vec3 } from "three/tsl";
import { cellsPer } from "./noiseMap.js";

/**
 * Low sun through drifting breaks in the clouds and diffuse skylight.
 */
export function createLight(preset, terrain, noise) {
  const { data, width, depth, x0, z0, cell } = terrain;
  const pixels = new Uint16Array(data.length);
  for (let i = 0; i < data.length; i++)
    pixels[i] = DataUtils.toHalfFloat(data[i]);
  const map = new DataTexture(pixels, width, depth, RGBAFormat, HalfFloatType);
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;

  // Height, sun past the dunes, open sky and facing at a ground position.
  const land = (xz) =>
    texture(
      map,
      xz
        .sub(vec2(x0 - cell / 2, z0 - cell / 2))
        .div(vec2(width * cell, depth * cell)),
    ).level(0);

  return { ...meadowLight(preset, noise, land), dispose: () => map.dispose() };
}

export function meadowLight(preset, noise, land, daylight) {
  const sun = daylight?.sun ?? vec3(...preset.sun),
    [wx, , wz] = preset.wind.direction,
    wind = vec2(wx, wz);

  // Patches of sunlight drift downwind with the clouds.
  function breaks(xz, time) {
    const p = xz.sub(wind.mul(time.mul(4.5)));
    const wide = texture(noise, p.mul(cellsPer(70))).level(0).r,
      fine = texture(noise, p.mul(cellsPer(24)).add(0.37)).level(0).g;
    return smoothstep(0.47, 0.64, wide.mul(0.7).add(fine.mul(0.3)));
  }

  // Sun reaching the top of the grass past the dunes and the clouds, 0 to 1.
  const direct = (xz, time, ground) =>
    ground.g.mul(breaks(xz, time).mul(0.36).add(0.64));
  const backlight = (p, eye) =>
    p.sub(eye).normalize().dot(sun).max(0).pow(5).toVar();

  // The grass self-shadows most strongly at the foot of a slope. The
  // highest tips still transmit light as they cross a backlit ridge.
  function grass(rgb, p, eye, time, haze) {
    const ground = land(p.xz).toVar();
    const above = p.y.sub(ground.r).div(preset.bladeStretch ?? 1);
    const ambient = daylight?.ambient ?? vec3(0.57, 0.62, 0.74);
    const sky = ambient.mul(ground.b.mul(0.45).add(0.55));
    const shaded = ground.a.oneMinus().mul(0.36);
    const reached = smoothstep(shaded.sub(0.2), shaded.add(0.32), above).mul(
      ground.a.mul(0.68).add(0.32),
    );
    const back = backlight(p, eye);
    const tips = smoothstep(0.22, 0.45, above).mul(back).mul(1.24);
    const light = direct(p.xz, time, ground);
    const sunlight = daylight?.beam ?? vec3(1.03, 0.96, 0.68);
    const beam = sunlight.mul(reached.add(tips)).mul(light);

    // Wind lifts the separate dust layer. Air attenuates equally over every slope.
    const distance = p.sub(eye).length().sub(6).max(0);
    const transmission = exp(
      distance.mul(daylight?.extinction ?? -0.0056),
    ).toVar();
    const fog = haze
      ? haze.mul(mix(1, mix(0.55, 1, back), transmission))
      : mix(vec3(0.29, 0.36, 0.41), vec3(0.81, 0.8, 0.73), back);
    return mix(fog, rgb.mul(sky.add(beam)), transmission);
  }

  return { land, direct, grass, backlight, haze: daylight?.haze };
}
