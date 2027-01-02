import {
  If,
  abs,
  cos,
  cross,
  exp,
  float,
  floor,
  fract,
  int,
  max,
  mix,
  normalize,
  pow,
  sin,
  smoothstep,
  sqrt,
  step,
  vec2,
  vec3,
} from "three/tsl";
// Three-dimensional showers of turning stars. Each little bundle opens
// along its own axis. Only the horizontal cloud has a common roll.
export default {
  variants: ["金穗散蕊", "蓝焰银砂", "横卷星云", "绯霞碎锦"],
  stars: 294,
  drag: 1.22,
  gravity: 1.17,
  life: 2.77,
  trail: 1.28,
  shape({
    variant,
    spiral,
    noiseKey,
    s,
    dir,
    speed,
    paint,
    primary,
    secondary,
    ash,
    honey,
    filament,
    scatter,
    delay,
    life,
    model,
    copper,
    strand,
  }) {
    If(variant.equal(int(2)), () => {
      const bladeT = floor(spiral.mul(6));
      const biasT = fract(bladeT.mul(0.618).add(noiseKey.mul(0.031))).sub(0.5);
      const az = bladeT
        .mul(6.283185)
        .div(6)
        .add(s.y.sub(0.5).mul(0.19))
        .add(noiseKey)
        .add(biasT.mul(0.33));
      dir.assign(
        vec3(cos(az), sin(az), s.x.sub(0.5).mul(0.56).add(biasT.mul(0.31))),
      );
      speed.assign(s.z.mul(0.63).add(0.34).add(biasT.mul(0.13)));
      paint.assign(mix(primary, secondary, smoothstep(0.52, 0.86, s.z)));
      ash.assign(mix(paint, honey, 0.23));
      filament.assign(0.83);
      scatter.assign(0.76);
    }).Else(() => {
      // 21 small sheaves of 14 grains, 42 of 7, or 14 of 21.
      const countT = float(21).toVar();
      If(variant.equal(int(1)), () => {
        countT.assign(42);
      });
      If(variant.equal(int(3)), () => {
        countT.assign(14);
      });
      const podT = floor(countT.mul(spiral));
      const seedT = fract(podT.mul(0.754878).add(noiseKey.mul(0.063)));
      const yawT = podT
        .mul(2.399963)
        .add(noiseKey)
        .add(seedT.sub(0.5).mul(0.21));
      const zT = podT.add(0.5).mul(2).div(countT).oneMinus();
      dir.assign(
        vec3(sqrt(zT.mul(zT).oneMinus()).mul(vec2(cos(yawT), sin(yawT))), zT),
      );
      dir.assign(normalize(dir.add(s.sub(0.5).mul(0.041))));
      delay.assign(seedT.mul(0.078));
      speed.assign(seedT.mul(0.15).add(0.76));
      life.assign(model.w.mul(s.z.mul(0.17).add(0.89)));
      paint.assign(mix(honey, primary, 0.41));
      ash.assign(mix(copper, honey, 0.29));
      If(variant.equal(int(1)), () => {
        speed.assign(seedT.mul(0.29).add(0.68));
        paint.assign(mix(vec3(0.14, 0.42, 1), primary, 0.34));
        ash.assign(paint.mul(0.68));
        strand.mulAssign(0.42);
        filament.mulAssign(0.48);
      });
      If(variant.equal(int(3)), () => {
        speed.assign(seedT.mul(0.21).add(0.61));
        paint.assign(mix(vec3(1, 0.048, 0.053), primary, 0.16));
        ash.assign(mix(paint, copper, 0.48));
        strand.mulAssign(0.69);
      });
      scatter.mulAssign(0.78);
    });
  },
  motion({
    variant,
    s,
    radial,
    dir,
    distanceOut,
    drag,
    pos,
    radialSpeed,
    coast,
    q,
    id,
    radius,
    extraVelocity,
    paint,
    honey,
    ash,
    copper,
    tip,
  }) {
    If(variant.equal(int(2)), () => {
      const bend = float(3.18)
        .sub(s.z.mul(2.12))
        .add(s.x.sub(0.5).mul(0.39))
        .mul(0.69);
      const spin = bend.mul(radial.oneMinus());
      const c = cos(spin);
      const d = sin(spin);
      const rise = vec3(0, cos(1.09), sin(1.09)).toVar();
      const x = dir.x.mul(c).sub(dir.y.mul(d)).toVar();
      const y = dir.y.mul(c).add(dir.x.mul(d)).toVar();
      const outward = vec3(x, 0, 0)
        .add(y.mul(rise))
        .add(dir.z.mul(vec3(0, rise.z.negate(), rise.y)))
        .toVar();
      const tangent = x
        .mul(rise)
        .sub(vec3(y, 0, 0))
        .mul(distanceOut.mul(bend).mul(drag).mul(radial))
        .toVar();
      pos.addAssign(
        outward
          .sub(dir)
          .mul(distanceOut.add(radialSpeed.mul(coast)))
          .add(tangent.mul(coast)),
      );
      dir.assign(outward.mul(radialSpeed).add(tangent));
      radialSpeed.assign(1);
    }).Else(() => {
      // The secondary impulse is local to the moving carrier. Its hot
      // grains keep the ejection velocity, then cool under ordinary drag.
      const flareT = s.x.mul(0.23).add(0.47).toVar();
      const extentT = float(0.19).toVar();
      If(variant.equal(int(1)), () => {
        flareT.assign(s.x.mul(0.42).add(0.31));
        extentT.assign(0.125);
      });
      If(variant.equal(int(3)), () => {
        flareT.assign(s.x.mul(0.25).add(0.84));
        extentT.assign(0.265);
      });
      const localT = max(0, q.sub(flareT));
      const turnT = exp(localT.mul(-2.31));
      const axisT = normalize(vec3(dir.y.negate(), dir.x, 0)).toVar();
      const rollT = id.mul(6.283185);
      const sprayT = cos(rollT)
        .mul(axisT)
        .add(sin(rollT).mul(cross(dir, axisT)))
        .toVar();
      sprayT.assign(
        sprayT.mul(s.y.mul(0.66).add(0.38)).add(dir.mul(s.z.sub(0.31))),
      );
      If(variant.equal(int(0)), () => {
        sprayT.y.subAssign(s.y.mul(0.52));
      });
      const kickT = radius.mul(extentT).mul(sprayT);
      const jetT = turnT.mul(2.31).mul(smoothstep(0, 0.057, localT));
      pos.addAssign(kickT.mul(turnT.oneMinus().add(jetT.mul(coast))));
      extraVelocity.addAssign(kickT.mul(jetT));
      const litT = smoothstep(0, 0.48, localT);
      If(variant.equal(int(0)), () => {
        paint.assign(
          mix(paint, vec3(1, 0.93, 0.72), litT.mul(step(0.43, s.x))),
        );
      })
        .ElseIf(variant.equal(int(1)), () => {
          paint.assign(
            mix(paint, vec3(0.89, 0.97, 1), litT.mul(step(0.47, s.z))),
          );
        })
        .Else(() => {
          paint.assign(mix(paint, mix(honey, vec3(1, 0.93, 0.77), s.y), litT));
          ash.assign(mix(ash, copper, litT));
        });
      tip.mulAssign(smoothstep(0, 0.17, localT).mul(0.36).add(0.84));
    });
  },
  burn({ power, q, s, variant }) {
    power.mulAssign(
      smoothstep(0.04, 0.35, q.sub(s.x.mul(0.13)))
        .mul(0.71)
        .add(0.22),
    );
    If(variant.equal(int(1)).and(s.z.greaterThanEqual(0.47)), () => {
      power.mulAssign(
        pow(max(0, sin(q.mul(18.7).add(s.y.mul(6.283185)))), 5)
          .mul(1.26)
          .add(1),
      );
    });
    If(variant.equal(int(3)), () => {
      power.mulAssign(
        exp(abs(q.sub(0.96).sub(s.x.mul(0.25))).mul(-6))
          .mul(0.92)
          .add(0.8),
      );
    });
  },
};
