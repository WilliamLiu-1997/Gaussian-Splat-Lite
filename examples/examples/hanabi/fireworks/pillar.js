import {
  If,
  abs,
  cos,
  float,
  floor,
  fract,
  int,
  min,
  mix,
  round,
  sin,
  smoothstep,
  step,
  uint,
  vec3,
} from "three/tsl";
// A rising lance sheds short horizontal whorls along its stem. Stacked
// breaks open at different heights, leaving spaces between the tiers.
export default {
  ground: true,
  stars: 432,
  drag: 1.79,
  gravity: 3.48,
  life: 1.32,
  trail: 0.65,
  variants: ["步步生花", "层楼金盏", "双生花柱", "棕榈灯台"],
  shape({
    base,
    span,
    star,
    noiseKey,
    s,
    delay,
    variant,
    flight,
    life,
    handoff,
    arrival,
    liftGain,
    id,
    dir,
    drag,
    speed,
    radius,
    paint,
    primary,
    secondary,
    ash,
    copper,
    tip,
    filament,
    scatter,
  }) {
    const axis = round(base.x.div(span.mul(0.978)).add(2.5)).sub(2.5);
    const tier = floor(star.div(36));
    const level = tier.div(11);
    const bearing = star.mul(2.39996).add(noiseKey);
    const top = level.mul(22).add(5).toVar();
    const lean = float(0).toVar();
    const reach = sin(level.mul(12.6)).mul(1.46).add(2.7).toVar();
    const rise = s.y.mul(1.45).add(3.6).toVar();
    delay.assign(level.mul(0.65).add(axis.add(2.5).mul(0.074)));
    If(variant.equal(int(1)), () => {
      const stepY = floor(tier.div(3));
      top.assign(stepY.mul(6.4).add(7));
      reach.assign(float(9.3).sub(stepY.mul(1.69)));
      rise.assign(s.z.mul(3.8).add(2.8));
      delay.assign(float(3).sub(stepY).mul(0.24).add(tier.mul(0.05)));
    })
      .ElseIf(variant.equal(int(2)), () => {
        lean.assign(
          float(uint(tier).mod(uint(2)))
            .mul(2)
            .oneMinus()
            .mul(level.mul(4.4).add(1.8)),
        );
        reach.assign(float(4.6).sub(level.mul(2.1)));
        delay.assign(abs(axis).mul(0.18).add(level.mul(0.41)));
      })
      .ElseIf(variant.equal(int(3)), () => {
        const cap = step(4, tier);
        top.assign(mix(tier.mul(4.2).add(5), level.mul(2.7).add(22), cap));
        reach.assign(mix(1.9, s.y.mul(5.4).add(5.6), cap));
        rise.assign(mix(5.9, s.x.mul(5.3).add(1.7), cap));
        delay.assign(float(2.5).sub(abs(axis)).mul(0.18).add(tier.mul(0.059)));
      });
    const fuseP = fract(noiseKey.mul(0.071).add(tier.mul(0.56984)));
    top.addAssign(fuseP.sub(0.5).mul(1.9));
    delay.addAssign(fuseP.mul(0.053));
    flight.assign(top.mul(0.022).add(0.32));
    life.mulAssign(s.y.mul(0.32).add(0.76));
    handoff.assign(
      vec3(lean.mul(min(1, span.div(25))), top, sin(tier).mul(1.4)),
    );
    arrival.assign(vec3(handoff.x.mul(0.83), 5, handoff.z.mul(0.83)));
    liftGain.assign(0.062);
    reach.mulAssign(
      id
        .mul(0.38)
        .add(0.68)
        .mul(min(1, span.div(24))),
    );
    dir.assign(
      vec3(
        reach.mul(cos(bearing)),
        rise.add(s.z.sub(0.5).mul(1.7)),
        reach.mul(sin(bearing)),
      )
        .div(9)
        .add(arrival.div(drag.mul(9))),
    );
    speed.assign(float(9).div(radius));
    paint.assign(mix(primary, secondary, step(0.56, level)));
    ash.assign(mix(copper, paint, 0.49));
    tip.assign(0.74);
    filament.assign(0.53);
    scatter.assign(0.72);
  },
  burn({ power, q }) {
    power.mulAssign(smoothstep(0, 0.13, q).mul(0.68));
  },
};
