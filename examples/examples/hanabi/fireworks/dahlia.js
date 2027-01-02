import { If, exp, float, int, mix, smoothstep, step, vec3 } from "three/tsl";
// Large, slow-burning stars. Alternating tips bloom late.
export default {
  variants: ["大星彩珠", "内外迟开", "无芯彩星", "缎带"],
  stars: 124,
  drag: 1.15,
  gravity: 1.26,
  life: 2.48,
  trail: 0.88,
  shape({
    paint,
    secondary,
    primary,
    s,
    ash,
    copper,
    speed,
    tip,
    filament,
    strand,
    life,
    model,
    fadeStart,
    variant,
    id,
    delay,
  }) {
    paint.assign(mix(secondary, primary, step(0.35, s.x)));
    ash.assign(mix(paint, copper, 0.18));
    speed.mulAssign(s.z.mul(0.1).add(0.93));
    // A dahlia burns mostly at the tip. Large stars decelerate more
    // slowly than a spray of fines and retain a soft, short fringe.
    tip.mulAssign(2.01);
    filament.mulAssign(0.36);
    strand.mulAssign(0.71);
    life.assign(model.w.mul(s.y.mul(0.17).add(0.89)));
    fadeStart.assign(0.81);
    If(variant.equal(int(1)), () => {
      const outerD = step(0.45, id);
      speed.mulAssign(outerD.mul(0.45).add(0.55));
      delay.addAssign(s.z.mul(0.13).add(0.26).mul(outerD));
      tip.mulAssign(float(1.22).sub(outerD.mul(0.42)));
      paint.assign(mix(secondary, primary, outerD));
      ash.assign(paint.mul(0.67));
    });
    If(variant.equal(int(2)), () => {
      speed.assign(s.z.mul(0.07).add(0.985));
      paint.assign(mix(primary, secondary, step(0.5, id)));
      ash.assign(paint);
      filament.assign(0);
      strand.mulAssign(0.25);
      tip.mulAssign(0.79);
    });
    If(variant.equal(int(3)), () => {
      strand.mulAssign(2.35);
      speed.mulAssign(0.87);
      filament.mulAssign(3.64);
    });
  },
  motion({ variant, q, coast, pos, dir, radius, s }) {
    If(variant.equal(int(3)), () => {
      // A brief sideways thrust decays. Sparks leave on the old tangent.
      const brakeD = exp(q.mul(-1.94));
      const sweepD = brakeD
        .mul(q.mul(1.94).add(1))
        .oneMinus()
        .add(q.mul(3.76).mul(brakeD).mul(coast));
      pos.addAssign(
        vec3(dir.z.negate(), 0, dir.x)
          .mul(radius)
          .mul(s.x.mul(0.15).add(0.27))
          .mul(sweepD),
      );
    });
  },
  burn({ phase, id, tint, heart, power, s }) {
    const edgeD = phase.add(id.sub(0.5).mul(0.058));
    tint.assign(mix(tint, heart, smoothstep(0.47, 0.76, edgeD)));
    power.mulAssign(
      s.x
        .mul(0.24)
        .add(0.83)
        .mul(
          smoothstep(0.49, 0.56, edgeD)
            .mul(0.23)
            .oneMinus()
            .add(smoothstep(0.56, 0.63, edgeD).mul(0.26)),
        ),
    );
  },
};
