import {
  If,
  abs,
  cos,
  cross,
  float,
  floor,
  fract,
  int,
  max,
  mix,
  normalize,
  sin,
  smoothstep,
  sqrt,
  step,
  uint,
  vec2,
  vec3,
} from "three/tsl";
// Hiroshima silver whistles and Omagari 2020, no. 2 青銀乱芯虹色グラデーション.
// The inner and outer fires each span a complete sphere. Their colours
// evolve along the path of each star, independent of camera orientation.
export default {
  variants: ["银笛飞旋", "虹彩蓝银芯"],
  stars: 736,
  drag: 1.23,
  gravity: 1.59,
  life: 3.42,
  trail: 1.34,
  profiles: {
    1: {
      silverTrace: true,
      stars: 408,
      drag: 1.9,
      gravity: 2.09,
      life: 2.22,
      trail: 0.87,
    },
  },
  shape({
    variant,
    star,
    noiseKey,
    s,
    dir,
    speed,
    delay,
    life,
    paint,
    primary,
    secondary,
    ash,
    honey,
    strand,
    gravity,
    fadeStart,
    scatter,
    glitter,
    id,
  }) {
    If(variant.equal(int(0)), () => {
      const unitP = floor(star.div(8));
      const altP = unitP.add(0.5).div(46).sub(1);
      const azP = unitP.mul(2.39996).add(noiseKey);
      s.x.assign(fract(unitP.mul(0.7548776)));
      s.z.assign(fract(unitP.mul(0.5698403).add(noiseKey.mul(0.0031))));
      dir.assign(
        vec3(
          vec2(cos(azP), sin(azP)).mul(sqrt(altP.mul(altP).oneMinus())),
          altP,
        ),
      );
      speed.assign(s.x.mul(0.32).add(0.73));
      delay.assign(s.z.mul(0.033));
      life.assign(s.z.mul(0.67).add(2.04));
      paint.assign(mix(primary, secondary, s.y.mul(0.19)));
      ash.assign(mix(primary, honey, 0.24));
      strand.mulAssign(0.65);
    }).Else(() => {
      const shellP = step(256, star).oneMinus();
      const yP = mix(
        star.sub(255.5).div(76),
        star.add(0.5).div(128),
        shellP,
      ).sub(1);
      const rimP = sqrt(max(0, yP.mul(yP).oneMinus()));
      const turnP = star
        .mul(2.39996323)
        .add(noiseKey)
        .add(s.x.sub(0.5).mul(0.072));
      dir.assign(
        normalize(
          vec3(rimP.mul(cos(turnP)), yP, rimP.mul(sin(turnP))).add(
            s.sub(0.5).mul(0.034),
          ),
        ),
      );
      dir.y.assign(float(0.91).sub(shellP.mul(0.086)).mul(dir.y).add(0.064));
      speed.assign(
        mix(s.y.mul(0.147).add(0.428), s.y.mul(0.103).add(1.044), shellP),
      );
      // A few long streamers escape the outer edge near its shoulder.
      speed.addAssign(
        step(0.906, s.z)
          .mul(0.148)
          .mul(shellP)
          .mul(smoothstep(0.15, 0.46, abs(yP)).oneMinus()),
      );
      gravity.mulAssign(shellP.mul(0.32).add(0.68));
      delay.assign(s.z.mul(0.023).add(shellP.oneMinus().mul(0.043)));
      life.assign(s.z.mul(0.16).add(2.06).sub(shellP.oneMinus().mul(0.12)));
      fadeStart.assign(0.77);
      scatter.mulAssign(0.37);
      glitter.mulAssign(1.52);
      paint.assign(
        mix(vec3(0.012, 0.104, 1), vec3(0.87, 0.95, 1), step(0.63, id)),
      );
      ash.assign(paint);
    });
  },
  motion({
    variant,
    s,
    q,
    coast,
    dir,
    pos,
    radius,
    tip,
    star,
    id,
    honey,
    paint,
    ash,
  }) {
    If(variant.equal(int(0)), () => {
      const twistP = step(0.5, s.x)
        .mul(2)
        .oneMinus()
        .mul(s.z.mul(5.31).add(9.4));
      const timeP = q.add(coast);
      const swivelP = timeP.mul(twistP).add(s.x.mul(6.28));
      const tangentP = normalize(vec3(dir.y.negate(), dir.x, 0)).toVar();
      const armP = tangentP
        .mul(cos(swivelP))
        .add(cross(dir, tangentP).mul(sin(swivelP)));
      pos.addAssign(
        armP
          .mul(radius)
          .mul(s.x.mul(0.046).add(0.039).add(s.y.mul(0.016)))
          .mul(smoothstep(0.31, 0.93, timeP)),
      );
      tip.mulAssign(1.35);
    }).ElseIf(star.lessThan(256), () => {
      // Warm ignition, randomly interleaved colour changes and a final
      // blush on the tips. Angular neighbours cross without broad stripes.
      const hueP = fract(id.add(dir.y.mul(0.27)).sub(dir.x.mul(0.12)));
      const greenP = vec3(0.12, 0.98, 0.52).toVar();
      const roseP = vec3(1, 0.082, 0.28).toVar();
      const iceP = vec3(0.28, 0.74, 1).toVar();
      const bandP = mix(honey, roseP, step(0.25, hueP)).toVar();
      bandP.assign(mix(bandP, greenP, step(0.46, hueP)));
      bandP.assign(mix(bandP, iceP, step(0.75, hueP)));
      const secondP = mix(roseP, greenP, step(0.5, s.z)).toVar();
      secondP.assign(mix(secondP, honey, step(0.76, id)));
      const progressP = q.add(s.x.sub(0.5).mul(0.26));
      paint.assign(
        mix(vec3(1, 0.41, 0.19), bandP, smoothstep(0.09, 0.52, progressP)),
      );
      paint.assign(mix(paint, secondP, smoothstep(0.52, 0.96, progressP)));
      paint.assign(
        mix(paint, roseP, smoothstep(1.24, 1.64, progressP).mul(s.y)),
      );
      ash.assign(mix(paint, honey, 0.56));
    });
  },
  burn({ variant, star, power, lane, q, tint, t, dt }) {
    If(variant.equal(int(0)), () => {
      const plumeP = step(0.5, float(uint(star).mod(uint(8))))
        .oneMinus()
        .toVar();
      power.mulAssign(mix(0.19, 1.54, plumeP));
    }).Else(() => {
      const insideP = step(256, star);
      // Render the live coloured star and the grains it has actually shed.
      // The silver core leaves fewer sparks than the outer streamers.
      If(lane.greaterThan(1.5), () => {
        power.mulAssign(mix(1, 0.36, insideP).mul(smoothstep(0, 0.12, q)));
      });
      If(insideP.greaterThan(0), () => {
        tint.assign(
          mix(tint, vec3(0.85, 0.91, 1), smoothstep(0.51, 1.06, q).mul(0.72)),
        );
      });
      power.mulAssign(smoothstep(1.87, 2.21, t.add(dt.mul(0.42))).oneMinus());
    });
  },
};
