import { SplatModifier } from "gaussian-splat-lite";
import {
  Data3DTexture,
  LinearFilter,
  RedFormat,
  RepeatWrapping,
  Vector3,
} from "three";
import {
  Break,
  Continue,
  Fn,
  If,
  Loop,
  exp,
  float,
  mix,
  normalize,
  positionWorldDirection,
  smoothstep,
  texture,
  texture3D,
  uniform,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { createNoiseMap } from "../storm-meadow/noiseMap.js";
import { preset } from "./preset.js";

export function createClouds({ density, turbulence }, sky, air) {
  const {
    cloudSpan: span,
    cloudHeight: height,
    cloudCell: cell,
    cloudScale: scale,
  } = preset;
  const size = span / cell;
  const volume = new Data3DTexture(density, size, size, height / cell);
  volume.wrapS = volume.wrapT = RepeatWrapping;
  volume.minFilter = volume.magFilter = LinearFilter;
  volume.format = RedFormat;
  volume.needsUpdate = true;

  const { sun, high, day } = sky;
  const sample = (p) => {
    const uv = p.xzy.div(vec3(span, span, height)).add(vec3(0.5, 0.5, 0));
    return texture3D(volume, uv)
      .level(0)
      .r.mul(255 / (preset.cloudDensityScale * cell));
  };

  const offset = uniform(new Vector3());
  const time = uniform(0);
  const textureMap = createNoiseMap(turbulence);
  const detail = (h) => smoothstep(0.085, 0.295, h);
  const eddies = (p, t) =>
    air
      .field(
        p.xz
          .add(p.y.mul(0.32))
          .mul(3 / span)
          .add(t.mul(0.0006)),
      )
      .sub(0.5);
  const noise = (uv) => texture(textureMap, uv).level(0).sub(0.5);

  function light(p, ray, distance) {
    const cosine = ray.dot(sun).max(0).toVar();

    // Use shorter steps near the sunlit edges.
    const tau = sample(p.add(sun.mul(16)))
      .mul(32)
      .add(sample(p.add(sun.mul(54))).mul(48))
      .add(sample(p.add(sun.mul(120))).mul(84))
      .add(sample(p.add(sun.mul(240))).mul(156))
      .add(sample(p.add(sun.mul(457))).mul(278))
      .toVar();
    const top = smoothstep(535, 1080, p.y);
    const scatter = exp(tau.mul(-0.86))
      .mul(0.48)
      .add(exp(tau.mul(-0.18)).mul(0.192))
      .toVar();
    const rim = cosine.pow(15).mul(0.55).add(0.77);
    const beam = mix(vec3(1.54, 0.83, 0.32), vec3(1, 0.98, 0.91), high)
      .mul(smoothstep(-0.055, 0.19, sun.y))
      .mul(scatter)
      .mul(rim);
    const ambient = sky.ambient
      .mul(top.mul(0.24).add(0.58))
      .mul(day.mul(0.72).add(0.28));
    const lit = ambient.add(beam);
    const tone = lit
      .min(0.85)
      .add(lit.sub(0.85).max(0).div(-0.15).exp().oneMinus().mul(0.15));
    return mix(sky.haze(ray), tone, distance.mul(-0.000163).exp());
  }

  // Up close, integrate the same splats as a volume to hide isolated kernels.
  const background = Fn(() => {
    const ray = normalize(positionWorldDirection).toVar();
    const rgb = sky.background.rgb.toVar();
    const weight = detail(ray.y).toVar();
    If(weight.greaterThan(0), () => {
      const sum = vec3(0).toVar();
      const through = float(1).toVar();

      // Follow cloud height overhead and cap the stride at grazing angles.
      const incline = ray.y.mul(ray.y).mul(0.75).add(0.25).sqrt().toVar();
      Loop(40, ({ i }) => {
        const d = exp(float(i).mul(0.054))
          .mul(340)
          .sub(offset.y)
          .div(incline)
          .toVar();
        const step = d.mul(0.054);
        const p = offset.add(ray.mul(d)).toVar();
        p.y.addAssign(ray.xz.dot(ray.xz).mul(d).mul(d).mul(0.0000105));
        If(p.y.lessThan(322), () => {
          Continue();
        });
        If(p.y.greaterThan(1820), () => {
          Break();
        });
        const flow = eddies(p, time).toVar();
        p.subAssign(flow.xyz.mul(vec3(60, 25, 55)));
        // Whole repeats keep both projections continuous across a tile boundary.
        const shape = noise(
          p.xy
            .mul(23)
            .add(p.z.mul(vec2(5, 7)))
            .div(span)
            .add(time.mul(0.00027)),
        )
          .add(
            noise(
              p.zy
                .mul(30)
                .add(p.x.mul(vec2(-12, 15)))
                .div(span)
                .sub(time.mul(0.00047)),
            ).brga,
          )
          .mul(0.715)
          .toVar();
        p.addAssign(shape.rgb.mul(vec3(88, 56, 88)));
        const fill = sample(p).mul(cell).toVar();
        If(fill.lessThan(0.004), () => {
          Continue();
        });
        const fold = noise(
          p.xz
            .mul(98)
            .add(p.y.mul(vec2(53, -32)))
            .div(span)
            .add(shape.ga.mul(0.19))
            .sub(time.mul(0.0011)),
        ).toVar();
        const thickness = fill
          .mul(1.78)
          .sub(shape.a.mul(0.18).add(fold.r.mul(0.21)).add(0.11).max(0.006))
          .max(0)
          .toVar();
        const alpha = exp(
          thickness
            .mul(step)
            .mul(weight)
            .mul(smoothstep(3300, 4650, d).oneMinus())
            .mul(-1.12 / cell),
        )
          .oneMinus()
          .toVar();
        const lit = light(p, ray, d);
        sum.addAssign(lit.mul(through).mul(alpha));
        through.mulAssign(alpha.oneMinus());
        If(through.lessThan(0.02), () => {
          Break();
        });
      });
      rgb.assign(rgb.mul(through).add(sum));
    });
    return vec4(rgb, 1);
  })();

  const modifier = new SplatModifier({
    uniforms: {
      origin: { type: "worldPosition", value: new Vector3() },
      observer: { type: "worldPosition", value: new Vector3() },
      clock: { type: "float", value: 0 },
    },
    tsl({ center, color, storageIndex }, { origin, observer, clock }) {
      const p = center.sub(origin).div(scale).toVar();
      const delta = center.sub(observer).div(scale).toVar();
      delta.xz.subAssign(delta.xz.div(span).add(0.5).floor().mul(span));
      const flow = eddies(p, clock).toVar();
      delta.addAssign(flow.xyz.mul(vec3(60, 25, 55)));
      delta.y.subAssign(delta.xz.dot(delta.xz).mul(0.0000105));
      center.assign(observer.add(delta.mul(scale)));

      const distance = delta.length().toVar();
      const ray = delta.div(distance).toVar();
      const fill = smoothstep(0.005, 0.16, sample(p).mul(cell));
      const opacity = detail(ray.y)
        .mul(-0.83)
        .add(1)
        .mul(fill.mul(0.61).add(0.28));
      color.a.mulAssign(
        storageIndex.lessThan(preset.cirrus).select(1, opacity),
      );
      color.rgb.assign(light(p, ray, distance));
      const fade = smoothstep(span * 0.34, span * 0.5, distance).oneMinus();
      color.a.mulAssign(fade.mul(flow.a.mul(1.04).add(0.86)));
    },
  });

  return {
    background,
    modifier,
    update(mesh, eye, clock) {
      const [x, , z] = preset.wind.direction;
      time.value = clock / scale;
      const drift = time.value * preset.wind.speed;
      const tile = (position, shift) =>
        (Math.round((position / scale - shift) / span) * span + shift) * scale;
      mesh.position.set(
        tile(eye.x, x * drift + 440),
        0,
        tile(eye.z, z * drift + 3000),
      );
      offset.value.subVectors(eye, mesh.position).divideScalar(scale);
      mesh.setParameter("origin", mesh.position);
      mesh.setParameter("observer", eye);
      mesh.setParameter("clock", time.value);
    },
    dispose() {
      volume.dispose();
      textureMap.dispose();
    },
  };
}
