import { SplatModifier } from "gaussian-splat-lite";
import * as THREE from "three";
import * as N from "three/tsl";
import { lightFalloff, referenceRadius } from "./revealSettings.js";

const distanceCost = 1.24;
const grainDelay = 0.52;
const waveExtent = referenceRadius * distanceCost;
const pointDelay = 0.48;
const pointFeather = 0.68;
// Include the latest point's delay and fade before starting the surface at the center.
const pointPassExtent = waveExtent + pointDelay + pointFeather;
const surfaceFeather = 0.4;
const pointScaleFactor = 0.1;
const dustLightFalloff = lightFalloff / 1.25 ** 2;
const particleChromaLimit = 0.25;
const layeredExtent =
  pointPassExtent + waveExtent + grainDelay + surfaceFeather;
export const surfaceStart = pointPassExtent / layeredExtent;
// Place each rim on the leading side of its transition.
const pointRimCenter = pointDelay * 0.5 + pointFeather * 0.25;
const surfaceRimCenter =
  pointPassExtent + grainDelay * 0.5 + surfaceFeather * 0.25;
const rimWidth = 0.065;
const rimCoreWidth = rimWidth * 0.21;

// Once the trailing edge passes this distance, every Splat inside it is fully revealed.
export function endWaveProgress(distance, layered) {
  const extent = layered ? layeredExtent : waveExtent;
  const trailingEdge = layered
    ? pointPassExtent + grainDelay + surfaceFeather
    : 2 * rimWidth;
  return (distanceCost * distance + trailingEdge) / extent;
}

const glsl = (layered) => `
  vec3 delta = (center - revealCenter) * inverseScale;
  float distance = ${distanceCost} * length(delta * metric);
  float front = waveProgress * ${layered ? layeredExtent : waveExtent} - distance;
  vec3 a = center - lightA, b = center - lightB, c = center - lightC;
  float nearestSq = min(dot(a,a), min(dot(b,b), dot(c,c)));
  float pass = min(1., ${
    layered
      ? `waveProgress < ${surfaceStart} ? waveProgress * ${1 / surfaceStart}
              : (waveProgress - ${surfaceStart}) * ${1 / (1 - surfaceStart)}`
      : "waveProgress"
  });
  float ripple = .22 * sin(dot(delta, vec3(2.4, 1.6, -.9)) + 4. * pass)
               + .10 * sin(dot(delta, vec3(-1.2, 2.1, 3.1)) - 3. * pass);
  float rippleFront = front + ripple * (4. * pass * (1. - pass));
  ${
    layered
      ? `
  uint h = seed;
  h ^= h >> 16u; h *= 0x7feb352du; h ^= h >> 15u; h *= 0x846ca68bu; h ^= h >> 16u;
  float variation = float(h >> 16u) / 65535.;
  float surface = smoothstep(0., ${surfaceFeather}, rippleFront - ${pointPassExtent} - ${grainDelay} * variation);`
      : ""
  }
  float falloff = ${layered ? `mix(${dustLightFalloff}, ${lightFalloff}, surface)` : lightFalloff};
  float lamp = lightPower * exp(-falloff * nearestSq * inverseScale * inverseScale);
  vec3 lampColor = lamp * (.18 + .90 * color.rgb);
  float rim = 1. - smoothstep(${rimCoreWidth}, ${rimWidth}, abs(rippleFront - ${layered ? surfaceRimCenter : rimWidth}));
  ${
    layered
      ? `
  if (surface < 1.) {
    vec3 pointColor = color.rgb * (.78 + .55 * variation) + vec3(.10 * variation * variation);
    float grain = float(h & 65535u) / 65535.;
    float lit = smoothstep(0., ${pointFeather}, rippleFront - ${pointDelay} * variation);
    float dust = lit * smoothstep(.69, .88, grain);
    float pointRim = 1. - smoothstep(${rimCoreWidth}, ${rimWidth}, abs(rippleFront - ${pointRimCenter}));
    rim = max(rim, pointRim);
    float visible = max(pointRim, max(lamp, dust));
    float tint = dust * (1. - lamp);
    vec3 dustColor = mix(color.rgb * .72, vec3(.94, .95, .96), .12 + .62 * pow(variation, 4.));
    pointColor = mix(pointColor, dustColor, tint);
    vec3 litPoint = pointColor + lampColor;
    float chroma = max(max(litPoint.r, litPoint.g), litPoint.b) - min(min(litPoint.r, litPoint.g), litPoint.b);
    if (chroma > ${particleChromaLimit}) {
      float luma = dot(litPoint, vec3(.2126, .7152, .0722));
      pointColor += (luma - litPoint) * (1. - ${particleChromaLimit} / chroma);
    }
    color.a *= mix(visible, 1., surface);

    float middleAxis = clamp(scale.z, min(scale.x, scale.y), max(scale.x, scale.y));
    float drift = particleMotion.x * (1. - surface);
    if (drift > 0.) {
      float a = particleMotion.y + variation * ${2 * Math.PI};
      float b = particleMotion.y * .61 + grain * ${2 * Math.PI};
      vec3 localOffset = middleAxis * drift * vec3(cos(a) * cos(b), sin(a) * cos(b), sin(b));
      vec4 q = normalize(rotation);
      vec3 t = 2. * cross(q.xyz, localOffset);
      center += localOffset + q.w * t + cross(q.xyz, t);
    }

    // Let the original major axis reappear first, following the orientation of each surface.
    vec3 axes = scale / max(max(scale.x, max(scale.y, scale.z)), .00001);
    vec3 growth = mix(vec3(surface * surface), vec3(surface * (2. - surface)), axes);
    scale = mix(max(scale, middleAxis) * ${pointScaleFactor}, scale, growth);
    color.rgb = mix(pointColor, color.rgb, surface);
  }`
      : `
  color.a *= rippleFront > 0. ? 1. : lamp;`
  }
  color.rgb = mix(color.rgb, vec3(1.), .87 * rim) + lampColor;
`;

function tsl({ center, scale, rotation, color, seed }, u, layered) {
  const delta = center.sub(u.revealCenter).mul(u.inverseScale).toVar();
  const distance = delta.mul(u.metric).length().mul(distanceCost).toVar();
  const front = u.waveProgress
    .mul(layered ? layeredExtent : waveExtent)
    .sub(distance)
    .toVar();
  const distanceSq = (light) => center.sub(light).lengthSq();
  const nearestSq = N.min(
    distanceSq(u.lightA),
    N.min(distanceSq(u.lightB), distanceSq(u.lightC)),
  );
  const pass = N.min(
    1,
    layered
      ? N.select(
          u.waveProgress.lessThan(surfaceStart),
          u.waveProgress.mul(1 / surfaceStart),
          u.waveProgress.sub(surfaceStart).mul(1 / (1 - surfaceStart)),
        )
      : u.waveProgress,
  ).toVar();
  const ripple = delta
    .dot(N.vec3(2.4, 1.6, -0.9))
    .add(pass.mul(4))
    .sin()
    .mul(0.22)
    .add(
      delta
        .dot(N.vec3(-1.2, 2.1, 3.1))
        .sub(pass.mul(3))
        .sin()
        .mul(0.1),
    );
  const rippleFront = front
    .add(ripple.mul(pass.mul(4).mul(pass.oneMinus())))
    .toVar();
  let variation;
  let grain;
  let surface;
  if (layered) {
    const h = N.uint(seed).toVar();
    h.bitXorAssign(h.shiftRight(16));
    h.mulAssign(N.uint(0x7feb352d));
    h.bitXorAssign(h.shiftRight(15));
    h.mulAssign(N.uint(0x846ca68b));
    h.bitXorAssign(h.shiftRight(16));
    variation = N.float(h.shiftRight(16)).div(65535).toVar();
    grain = N.float(h.bitAnd(65535)).div(65535);
    surface = N.smoothstep(
      0,
      surfaceFeather,
      rippleFront.sub(pointPassExtent).sub(variation.mul(grainDelay)),
    ).toVar();
  }
  const falloff = layered
    ? N.mix(dustLightFalloff, lightFalloff, surface)
    : N.float(lightFalloff);
  const lamp = u.lightPower
    .mul(
      nearestSq
        .mul(u.inverseScale)
        .mul(u.inverseScale)
        .mul(falloff.negate())
        .exp(),
    )
    .toVar();
  const lampColor = color.rgb.mul(0.9).add(0.18).mul(lamp).toVar();
  const rimAt = (offset) =>
    N.smoothstep(
      rimCoreWidth,
      rimWidth,
      rippleFront.sub(offset).abs(),
    ).oneMinus();
  const rim = rimAt(layered ? surfaceRimCenter : rimWidth).toVar();
  if (layered) {
    N.If(surface.lessThan(1), () => {
      let pointColor = color.rgb
        .mul(variation.mul(0.55).add(0.78))
        .add(variation.mul(variation).mul(0.1));
      const lit = N.smoothstep(
        0,
        pointFeather,
        rippleFront.sub(variation.mul(pointDelay)),
      );
      const dust = lit.mul(N.smoothstep(0.69, 0.88, grain)).toVar();
      const pointRim = rimAt(pointRimCenter).toVar();
      const visible = N.max(pointRim, N.max(lamp, dust));
      rim.assign(N.max(pointRim, rim));
      const tint = dust.mul(lamp.oneMinus()).toVar();
      const dustColor = N.mix(
        color.rgb.mul(0.72),
        N.vec3(0.94, 0.95, 0.96),
        variation.pow(4).mul(0.62).add(0.12),
      );
      pointColor = N.mix(pointColor, dustColor, tint).toVar();
      const litPoint = pointColor.add(lampColor).toVar();
      const chroma = N.max(litPoint.r, litPoint.g, litPoint.b)
        .sub(N.min(litPoint.r, litPoint.g, litPoint.b))
        .toVar();
      N.If(chroma.greaterThan(particleChromaLimit), () => {
        const luma = litPoint.dot(N.vec3(0.2126, 0.7152, 0.0722));
        pointColor.addAssign(
          luma
            .sub(litPoint)
            .mul(N.float(particleChromaLimit).div(chroma).oneMinus()),
        );
      });
      color.a.mulAssign(N.mix(visible, 1, surface));
      const middleAxis = N.clamp(
        scale.z,
        N.min(scale.x, scale.y),
        N.max(scale.x, scale.y),
      ).toVar();
      const drift = u.particleMotion.x.mul(surface.oneMinus()).toVar();
      N.If(drift.greaterThan(0), () => {
        const a = u.particleMotion.y.add(variation.mul(2 * Math.PI));
        const b = u.particleMotion.y.mul(0.61).add(grain.mul(2 * Math.PI));
        const direction = N.vec3(
          a.cos().mul(b.cos()),
          a.sin().mul(b.cos()),
          b.sin(),
        );
        const localOffset = direction.mul(middleAxis.mul(drift)).toVar();
        const q = rotation.normalize().toVar();
        const t = q.xyz.cross(localOffset).mul(2).toVar();
        center.addAssign(localOffset.add(q.w.mul(t)).add(q.xyz.cross(t)));
      });
      const axes = scale.div(
        N.max(N.max(scale.x, N.max(scale.y, scale.z)), 0.00001),
      );
      const growth = N.mix(
        N.vec3(surface.mul(surface)),
        N.vec3(surface.mul(N.float(2).sub(surface))),
        axes,
      );
      scale.assign(
        N.mix(N.max(scale, middleAxis).mul(pointScaleFactor), scale, growth),
      );
      color.rgb.assign(N.mix(pointColor, color.rgb, surface));
    });
  } else {
    color.a.mulAssign(N.select(rippleFront.greaterThan(0), 1, lamp));
  }
  color.rgb.assign(N.mix(color.rgb, N.vec3(1), rim.mul(0.87)).add(lampColor));
}

function createRevealModifier(layered, prefix) {
  const position = () => ({
    type: "worldPosition",
    value: new THREE.Vector3(),
  });
  const uniforms = {
    waveProgress: { type: "float", value: 0 },
    inverseScale: { type: "float", value: 1 },
    revealCenter: position(),
    metric: { type: "vec3", value: new THREE.Vector3(1, 1, 1) },
    lightPower: { type: "float", value: 0 },
    lightA: position(),
    lightB: position(),
    lightC: position(),
    ...(layered && {
      particleMotion: { type: "vec2", value: new THREE.Vector2() },
    }),
  };
  const entries = Object.entries(uniforms);
  const parameters = Object.freeze(
    Object.fromEntries(entries.map(([name]) => [name, prefix + name])),
  );
  const scopedUniforms = Object.fromEntries(
    entries.map(([name, spec]) => [parameters[name], spec]),
  );
  const locals = entries.map(([name, { type }]) => {
    const glslType = type === "worldPosition" ? "vec3" : type;
    return `${glslType} ${name} = ${parameters[name]};`;
  });
  const modifier = new SplatModifier({
    glsl: `${locals.join("\n")}\n${glsl(layered)}`,
    tsl: (splat, scoped) => {
      const local = Object.fromEntries(
        entries.map(([name]) => [name, scoped[parameters[name]]]),
      );
      tsl(splat, local, layered);
    },
    uniforms: scopedUniforms,
  });
  return Object.freeze({ modifier, parameters });
}

const variants = [[], []];

/** The shared modifier and its uniform names. Set values on each target. */
export function getRevealModifier(layered = false, slot = 0) {
  const list = variants[Number(layered)];
  list[slot] ??= createRevealModifier(
    layered,
    `reveal${layered ? "Dual" : "Single"}${slot}_`,
  );
  return list[slot];
}
