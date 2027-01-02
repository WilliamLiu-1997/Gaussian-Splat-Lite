import {
  If,
  cos,
  exp,
  float,
  int,
  max,
  mix,
  sign,
  sin,
  smoothstep,
  sqrt,
  step,
  vec2,
  vec3,
} from "three/tsl";
// Zanko. Once the outer fire recedes, a few sheltered lights hang in the wind.
export default {
  variants: ["孤灯残光", "三星伴月", "浮灯花环", "两岸渔灯"],
  stars: 544,
  drag: 1.38,
  gravity: 1.08,
  life: 4.74,
  trail: 0.85,
  shape({
    star,
    dir,
    angle,
    life,
    s,
    ash,
    honey,
    primary,
    variant,
    speed,
    id,
    noiseKey,
    gravity,
    model,
    strand,
    paint,
    secondary,
    heart,
    copper,
    tip,
    filament,
  }) {
    If(star.lessThan(528), () => {
      const z = star.add(0.5).div(264).sub(1);
      dir.assign(
        vec3(sqrt(z.mul(z).oneMinus()).mul(vec2(cos(angle), sin(angle))), z),
      );
      life.assign(s.z.mul(0.27).add(1.89));
      ash.assign(mix(honey, primary, 0.68));
      If(variant.equal(int(1)), () => {
        speed.mulAssign(step(0.32, id).mul(0.29).add(0.68));
        dir.y.addAssign(0.18);
      });
      If(variant.equal(int(2)), () => {
        dir.y.mulAssign(0.78);
        speed.mulAssign(s.x.mul(0.06).add(0.91));
      });
      If(variant.equal(int(3)), () => {
        dir.assign(dir.mul(0.74).add(vec3(0.26, 0.18, 0.15).mul(sign(dir.x))));
      });
    }).Else(() => {
      const lamp = star.sub(528);
      const az = lamp.mul(2.399963).add(noiseKey).toVar();
      dir.assign(vec3(0, 0.09, 0));
      If(variant.equal(int(1)), () => {
        az.assign(lamp.mul(2.094395).add(1.53));
        dir.assign(
          vec3(
            cos(az).mul(0.29),
            sin(az).mul(0.27).add(0.08),
            cos(az).mul(0.16),
          ),
        );
      });
      If(variant.equal(int(2)), () => {
        dir.assign(
          vec3(
            cos(az).mul(0.61),
            sin(az).mul(0.26).add(0.13),
            sin(az).mul(0.49).add(cos(az).mul(0.26)),
          ),
        );
      });
      If(variant.equal(int(3)), () => {
        dir.assign(
          vec3(sign(lamp.sub(7.5)).mul(0.32), s.z.mul(0.46), sin(az).mul(0.28)),
        );
      });
      dir.addAssign(s.sub(0.5).mul(0.106));
      speed.assign(s.x.mul(0.21).add(0.85));
      gravity.assign(0.36);
      life.assign(model.w.mul(s.z.mul(0.16).add(0.87)));
      strand.assign(0.37);
      paint.assign(mix(secondary, heart, step(0.49, s.x)));
      ash.assign(mix(paint, copper, 0.46));
      tip.assign(mix(3.4, 2.31, step(1.5, float(variant))));
      filament.assign(0);
    });
  },
  motion({ star, q, pos, s }) {
    If(star.greaterThanEqual(528), () => {
      // Once the parachute opens, crosswind gradually takes over.
      const driftZ = max(0, q.sub(1.17));
      const sway = exp(driftZ.mul(-1.06)).oneMinus();
      pos.x.addAssign(driftZ.sub(sway.div(1.06)).mul(s.x.mul(0.08).add(0.1)));
      pos.z.addAssign(sin(driftZ.mul(1.67).add(star)).mul(0.37).mul(sway));
    });
  },
  burn({ star, variant, q, s, power, tint, honey }) {
    If(star.greaterThanEqual(528), () => {
      const count = step(0.5, float(variant))
        .mul(2)
        .add(1)
        .add(step(1.5, float(variant)).mul(13))
        .toVar();
      const wakeZ = q.sub(s.y.mul(0.27));
      power.mulAssign(
        step(count, star.sub(528))
          .oneMinus()
          .mul(smoothstep(1.54, 1.93, wakeZ))
          .mul(s.z.mul(0.27).add(1.84)),
      );
      tint.assign(mix(tint, honey, smoothstep(2.86, 4.03, wakeZ).mul(0.45)));
    });
  },
};
