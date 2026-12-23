import { SplatModifier } from "gaussian-splat-lite";
import { Vector3 } from "three";
import { cos, fract, mix, sin, smoothstep, vec2, vec3, vec4 } from "three/tsl";
import { cellsPer } from "./noiseMap.js";
import { after, weather } from "./wind.js";

/** Seeds tumble inside the moving streamers. */
export function createDustModifier(light, air, wake, { sea, dustSpan }) {
  const uniforms = weather();
  if (dustSpan)
    uniforms.observer = { type: "worldPosition", value: new Vector3() };
  return new SplatModifier({
    uniforms,
    tsl: (splat, { clock, gale, sent, eye, observer }) => {
      const { center, renderOrigin, rotation, scale, color, shapeAmount } =
        splat;
      const start = (
        dustSpan ? center.sub(observer) : center.add(renderOrigin)
      ).toVar();
      const world = (p) => (dustSpan ? p.add(eye.xz) : p);
      let coverage;
      if (dustSpan) {
        const span = start.y.add(eye.y).round().toVar();
        const tile = start.xz.div(span).add(0.5).floor();
        start.xz.subAssign(tile.mul(span));
        const radius = start.xz.length().toVar();
        const edge = (width) => smoothstep(0.34, 0.5, radius.div(width));
        coverage = edge(span)
          .oneMinus()
          .mul(span.equal(dustSpan).select(1, edge(dustSpan)));
      }
      const seed = color.a.greaterThan(0.75).select(1, 0).toVar();
      const random = color.rgb.toVar();
      const life = random.g.mul(1.4).add(2.7);
      const age = fract(clock.div(life).add(random.r)).toVar();
      const { drift } = air;
      const elapsed = age.mul(life).toVar();

      // Sample the gust where the wisp started. Its launch speed stays
      // fixed until it fades out, even as the front moves on.
      const origin = start.xz
        .sub(air.direction.mul(life.mul(drift * 0.5)))
        .toVar();
      const launch = air.gust(world(origin), clock.sub(elapsed)).toVar();
      const phase = age.mul(8).add(random.b.mul(37));
      const sway = sin(phase).mul(age).mul(0.37);
      const speed = launch.mul(0.5).add(random.b.mul(0.14)).add(0.7).mul(drift);
      const offset = origin
        .add(air.direction.mul(elapsed.mul(speed)))
        .add(air.side.mul(sway))
        .toVar();
      const brush = wake.lean(world(offset)).toVar();
      const pressure = brush.length().min(1).toVar();
      const lift = pressure.mul(dustSpan ? seed.max(0.42) : seed);
      offset.addAssign(brush.mul(dustSpan ? 0.56 : 0.24));
      const xz = world(offset).toVar();

      const { along, across, wind, blow } = air.flow(xz, clock, gale, sent);
      if (dustSpan) {
        // The wing wake lifts mist and seeds even in otherwise still air.
        wind.addAssign(pressure);
        blow.addAssign(pressure.mul(1.24));
      }
      const plume = air
        .field(vec2(along.mul(cellsPer(6)), across.mul(cellsPer(2.6))))
        .toVar();
      const streak = air
        .field(
          vec2(
            along.mul(cellsPer(4.8)),
            across.add(plume.b).mul(cellsPer(0.72)),
          ),
        )
        .toVar();
      const land = light.land(xz).toVar();

      // Older wisps carry the height of the crest out over the lee slope.
      const trail = age.mul(2.7).add(0.75);
      const upwind = light.land(xz.sub(air.direction.mul(trail))).r;
      const lee = upwind.sub(land.r).clamp(0, 1.8).mul(0.69);
      const wisp = random.b.mul(0.68).add(0.08).mul(plume.a.mul(0.5).add(0.75));
      const loft = mix(wisp, random.b.mul(random.b).add(0.34), seed);
      const height = plume.r
        .mul(0.7)
        .add(streak.b.mul(0.48))
        .add(seed.mul(0.56))
        .add(0.39);
      const rise = sin(age.mul(Math.PI)).mul(height).mul(wind.add(1).mul(0.68));
      const y = land.r
        .add(0.19)
        .add(loft.mul(lee.add(rise)))
        .add(lift.mul(0.62))
        .add(sin(phase).mul(0.06));
      const p = vec3(xz.x, y, xz.y).toVar();
      if (dustSpan) {
        center.assign(observer.add(vec3(offset.x, y.sub(eye.y), offset.y)));
      } else center.assign(p.sub(renderOrigin));

      const ahead = light.land(xz.add(air.direction.mul(0.85))).r;
      const behind = light.land(xz.sub(air.direction.mul(0.85))).r;
      const slope = ahead.sub(behind).mul(0.29).clamp(-0.46, 0.46);
      const half = mix(slope, sin(phase.mul(1.4)).mul(1.25), seed);
      rotation.assign(
        after(
          vec4(vec3(air.side.x, 0, air.side.y).mul(sin(half)), cos(half)),
          rotation,
        ),
      );
      scale.mulAssign(age.mul(0.52).add(0.8));
      shapeAmount.assign(0);

      const veil = smoothstep(0.2, 0.78, plume.g)
        .mul(0.48)
        .add(smoothstep(0.2, 0.8, streak.a).mul(0.38))
        .add(0.14);
      const fade = smoothstep(0, 0.18, age).mul(
        smoothstep(0.58, 1, age).oneMinus(),
      );
      const close = smoothstep(3, 7, p.sub(eye).length());
      const sunlit = light.direct(xz, clock, land).toVar();
      const exposed = land.b.mul(land.g.mul(0.45).add(0.55));
      const back = light.backlight(p, eye);

      // Launch sets the speed. Only the current gust can keep mist and seeds visible.
      const lifted = blow.div(wind.add(1)).toVar();
      const remaining = lifted.mul(plume.b.mul(0.66).add(0.5));
      const ridge = smoothstep(0.8, 1, land.b);
      const dust = mix(lifted, remaining, age.mul(0.4).add(0.28))
        .mul(veil)
        .mul(exposed)
        .mul(ridge.mul(0.82).add(0.54))
        .mul(back.mul(0.037).add(0.042));
      const fleck = blow
        .mul(0.68)
        .add(lifted.mul(0.54))
        .mul(cos(half.mul(2)).abs().mul(0.88).add(0.12));
      color.a.assign(
        mix(dust, fleck, seed)
          .mul(fade)
          .mul(close)
          .mul(sunlit.mul(0.55).add(0.45))
          .mul(coverage ?? smoothstep(sea, 0, land.r)),
      );

      const mist = mix(
        vec3(0.4275, 0.4575, 0.4275),
        vec3(0.90125, 0.88, 0.7655),
        sunlit,
      );
      const seedColor = mix(
        vec3(0.47, 0.5, 0.45),
        vec3(0.95, 0.92, 0.764),
        sunlit,
      );
      color.rgb.assign(mix(mist, seedColor, seed));
      if (light.haze)
        color.rgb.mulAssign(light.haze(p.sub(eye).normalize()).mul(1.15));
    },
  });
}
