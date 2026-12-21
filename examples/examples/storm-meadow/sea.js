import {
  Break,
  If,
  Loop,
  cameraPosition,
  cos,
  dFdx,
  dFdy,
  exp,
  float,
  log2,
  mix,
  reflect,
  sin,
  smoothstep,
  texture,
  vec2,
  vec3,
} from "three/tsl";
import { cellsPer } from "./noiseMap.js";
import { waveCycles } from "./waves.js";

/** Intersect the swell, then light the rippled surface from the storm sky. */
export function sea(
  ray,
  mist,
  { waterLevel, air, gale, sunward, time, maps, skylight },
) {
  const { waves, slopes, clouds } = maps;
  const { direction: wind, side, speed } = air;
  const down = ray.y.negate().max(0.001);
  const distance = cameraPosition.y.sub(waterLevel).div(down);
  const toWind = (p) => vec2(p.dot(side), p.dot(wind));
  const flat = toWind(cameraPosition.xz.add(ray.xz.mul(distance))).toVar();
  const dx = dFdx(flat).length(),
    dy = dFdy(flat).length();
  const lod = log2(mix(dx, dy, 0.28).mul(waves.image.width)).toVar();

  // In deep water a group travels at half the phase speed. Advance
  // the crests inside that moving group by the other half.
  function band(span, height, offset) {
    const k = (2 * Math.PI * waveCycles) / span;
    const travel = time.mul(0.5 * Math.sqrt(9.81 / k)).toVar();
    const angle = travel.mul(k);
    const phase = vec2(cos(angle), sin(angle).negate()).toVar();
    const level = lod.sub(Math.log2(span)).max(0).toVar();
    const uv = (p) => p.sub(vec2(0, travel)).div(span).add(offset);
    const field = (p) => texture(waves, uv(p)).level(level).sub(0.5);
    return {
      height: (p) => field(p).rg.dot(phase).mul(height),
      sample(p) {
        const pair = texture(slopes, uv(p)).level(level).sub(0.5).toVar();
        const gradient = pair.rg
          .mul(phase.x)
          .add(pair.ba.mul(phase.y))
          .mul(height * k)
          .toVar();
        return { gradient, crest: field(p).ba.dot(phase) };
      },
    };
  }

  const water = mist
    .mul(mix(1, 0.927, smoothstep(0, 0.055, ray.y.negate())))
    .toVar();
  If(ray.y.lessThan(0), () => {
    const swell = band(244, 2.67, vec2(0.34, 0.53));
    const chop = band(57, 0.61, vec2(0.72, 0.81));

    // Search from crest to trough for the first visible surface.
    const parallax = toWind(ray.xz).div(down.max(0.046)).toVar();
    const limit = 2.4,
      steps = 16,
      step = (2 * limit) / steps;
    const surface = float(-limit).toVar();
    const previous = float(0).toVar();
    Loop(steps + 1, ({ i }) => {
      const h = float(i).mul(-step).add(limit);
      const p = flat.sub(parallax.mul(h)).toVar();
      const error = swell.height(p).add(chop.height(p)).sub(h).toVar();
      If(error.greaterThanEqual(0), () => {
        surface.assign(h.add(error.div(error.sub(previous)).mul(step)));
        Break();
      });
      previous.assign(error);
    });

    const hit = flat.sub(parallax.mul(surface)).toVar();
    const long = swell.sample(hit);
    const medium = chop.sample(hit);

    const flow = hit.sub(vec2(0, time.mul(speed * 0.5)));
    const group = air
      .field(flow.mul(cellsPer(34)))
      .sub(0.5)
      .toVar();
    const shift = air
      .field(flow.mul(cellsPer(7)))
      .sub(0.5)
      .toVar();
    const p = hit.add(shift.rg.mul(2.15)).add(group.ba.mul(6.2)).toVar();

    // Wind stretches the foam into drifting streaks. These also break up
    // the finer ripples, keeping the reflected sky off a regular grid.
    const foamPoint = p.sub(vec2(0, time.mul(speed * 0.58)));
    const spray = texture(
      clouds,
      foamPoint.mul(vec2(0.122, 0.15)).add(shift.br.mul(0.32)),
    )
      .level(lod.sub(2.9).max(0))
      .sub(0.5)
      .toVar();
    const eddy = texture(
      clouds,
      p
        .sub(vec2(0, time.mul(speed * 0.33)))
        .mul(vec2(0.58, 0.406))
        .add(spray.ba.mul(0.29)),
    )
      .level(lod.sub(1.2).max(0))
      .sub(0.5)
      .toVar();

    // Local wind roughens the short waves while the swell rolls through.
    const strength = gale
      .mul(group.g.mul(0.6).add(shift.b.mul(0.33)).add(1))
      .toVar();
    const roughness = strength
      .mul(0.52)
      .add(0.32)
      .mul(surface.mul(0.29).add(1));
    const small = eddy.rg.add(spray.gb).mul(0.38);
    const gradient = long.gradient
      .add(medium.gradient)
      .add(small.mul(roughness))
      .toVar();
    const slope = side.mul(gradient.x).add(wind.mul(gradient.y)).toVar();
    const normal = vec3(slope.x.negate(), 1, slope.y.negate())
      .normalize()
      .toVar();

    const reflected = reflect(ray, normal).toVar();
    const grazing = ray.dot(normal).negate().clamp(0, 1).oneMinus().pow(4);
    const facing = reflected.xz.dot(sunward).max(0);
    const lateral = reflected.xz.dot(vec2(sunward.y, sunward.x.negate()));

    const sky = skylight(reflected);
    const light = group.a.mul(0.52).add(shift.a.mul(0.2)).add(1.06).toVar();
    const crest = long.crest
      .mul(0.68)
      .add(medium.crest.mul(0.55))
      .add(eddy.b.mul(0.26))
      .toVar();
    const thin = smoothstep(-0.55, 1.1, surface.add(crest.mul(1.37)));
    const deep = mix(
      vec3(0.073, 0.122, 0.158),
      vec3(0.166, 0.265, 0.288),
      thin,
    );
    const visible = smoothstep(-0.77, 0.0, reflected.y).mul(0.32).add(0.68);
    const day = normal.xz.dot(sunward).mul(0.18);
    const body = mix(deep, sky, grazing.mul(0.59).add(0.3).mul(visible)).add(
      vec3(1, 0.94, 0.85).mul(day),
    );

    const opening = exp(facing.sub(1).mul(14));
    const glint = exp(
      lateral
        .div(0.054)
        .pow(2)
        .add(reflected.y.sub(0.11).div(0.178).pow(2))
        .negate(),
    );
    const daylight = opening
      .mul(glint.mul(0.96).add(0.34))
      .mul(smoothstep(-0.15, 0.075, reflected.y).mul(0.68).add(0.32));

    // Wind shears foam off the steep, breaking faces.
    const breaking = crest
      .sub(gradient.y.mul(0.14))
      .add(group.b.mul(0.16))
      .add(strength.sub(1).mul(0.095));
    const froth = smoothstep(-0.15, 0.14, spray.a.add(eddy.a.mul(0.6)));
    const spill = smoothstep(0.145, 0.406, breaking.add(spray.r.mul(0.36)));
    const trail = smoothstep(
      0.14,
      0.38,
      breaking.add(long.gradient.y.mul(0.9)),
    );
    const foam = spill
      .mul(froth.mul(0.73).add(0.27))
      .add(trail.mul(froth).mul(0.24));

    const lit = body
      .mul(light)
      .add(vec3(1, 0.915, 0.78).mul(daylight))
      .add(vec3(0.493, 0.523, 0.525).mul(foam));
    const haze = group.r.mul(0.002).add(0.0032);
    water.assign(mix(water, lit, exp(distance.mul(haze).negate())));
  });
  return water;
}
