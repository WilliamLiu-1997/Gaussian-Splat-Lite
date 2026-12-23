import { ACESFilmicToneMapping, MathUtils, Vector3 } from "three";
import { sky } from "three/addons/objects/SkyMesh.js";
import {
  Fn,
  If,
  hash,
  mix,
  normalize,
  positionWorldDirection,
  rtt,
  sRGBTransferOETF,
  smoothstep,
  toneMapping,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from "three/tsl";

function atmosphere(ray, sun) {
  const air = sky(ray);
  air.sunPosition = sun;
  air.rayleigh.value = 1.05;
  air.mieCoefficient.value = 0.00155;
  air.mieDirectionalG.value = 0.835;
  air.cloudCoverage.value = 0;
  return air;
}

function stars(ray) {
  const p = ray.xz.div(ray.y.max(0).add(1)).add(1).mul(168);
  const cell = p.floor();
  const seed = hash(cell.x.add(cell.y.mul(512)));
  return smoothstep(0.971, 1, seed).mul(
    smoothstep(0, 0.22, p.fract().sub(0.5).length()).oneMinus(),
  );
}

export function createSky() {
  const sun = uniform(new Vector3());
  const day = uniform(1),
    direct = uniform(1),
    high = uniform(1),
    dip = uniform(0);
  const up = new Vector3(0, 1, 0);

  function setTime(hours) {
    const angle = ((hours - 12) * Math.PI) / 12;
    const noon = Math.cos(angle);
    const direction = sun.value
      .set(Math.sin(angle), noon * 0.8, -noon * 0.6)
      .applyAxisAngle(up, Math.PI * 0.45);
    day.value = MathUtils.smoothstep(direction.y, -0.18, 0.12);
    direct.value = MathUtils.smoothstep(direction.y, -0.018, 0.1);
    high.value = MathUtils.smoothstep(direction.y, 0, 0.35);
    strip.textureNeedsUpdate = true;
  }

  const exposure = mix(0.28, 0.13, high);
  const display = (light, height) => {
    const twilight = mix(vec3(0.031, 0.063, 0.14), vec3(0.18, 0.27, 0.54), day);
    const night = twilight.mul(height.max(0).mul(-7).exp().mul(1.1).add(1));
    return sRGBTransferOETF(
      toneMapping(ACESFilmicToneMapping, exposure, light).rgb,
    ).add(night.mul(day.oneMinus()));
  };

  // The two rows cache the horizon and the sky 30° above it by angle to the sun.
  const along = sun.xz.normalize();
  const cosine = uv().x.mul(2).sub(1);
  const side = vec2(along.y, along.x.negate());
  const direction = along
    .mul(cosine)
    .add(side.mul(cosine.mul(cosine).oneMinus().sqrt()));
  const altitude = uv().y.lessThan(0.5).select(0, 0.5);
  const horizontal = direction.mul(altitude.mul(altitude).oneMinus().sqrt());
  const edge = atmosphere(vec3(horizontal.x, altitude, horizontal.y), sun);
  edge.showSunDisc.value = 0;
  const strip = rtt(vec4(display(edge, altitude), 1), 256, 2, {
    autoUpdate: false,
    depthBuffer: false,
  });
  const sample = (u, v) => strip.sample(vec2(u, v)).level(0).rgb;
  const haze = (ray) => sample(ray.xz.dot(along).mul(0.5).add(0.5), 0.25);

  // Blend both rows for diffuse light and use the sun-facing horizon for direct light.
  const ambient = sample(0.5, 0.5)
    .sqrt()
    .mul(vec3(1, 1.04, 1.12));
  const beam = sample(1, 0.25).mul(
    mix(vec3(1.75, 1.09, 0.54), vec3(1.46, 1.39, 0.91), high),
  );

  const ray = normalize(positionWorldDirection.add(vec3(0, dip, 0)));
  const air = atmosphere(ray, sun);
  const background = Fn(() => {
    const light = air.rgb.min(84).toVar();
    const angle = ray.dot(sun).sub(1).min(0);
    const halo = angle
      .mul(620)
      .exp()
      .add(angle.mul(3400).exp().mul(2))
      .mul(smoothstep(-0.015, 0.1, sun.y));
    light.addAssign(
      mix(vec3(3.1, 1.17, 0.25), vec3(5.4, 4.47, 3.13), high).mul(halo),
    );

    const color = display(vec4(light, 1), ray.y).toVar();
    If(ray.y.lessThan(0), () => {
      color.assign(haze(ray));
    });
    If(day.lessThan(1), () => {
      const visibility = day
        .oneMinus()
        .pow(2)
        .mul(smoothstep(0.03, 0.24, ray.y));
      color.addAssign(stars(ray).mul(0.72).mul(visibility));
    });
    return vec4(color, 1);
  })();

  return {
    background,
    sun,
    high,
    day,
    ambient,
    beam,
    direct,
    haze,
    dip,
    extinction: uniform(-0.0056),
    setTime,
    dispose() {
      air.dispose();
      edge.dispose();
      strip.dispose();
    },
  };
}
