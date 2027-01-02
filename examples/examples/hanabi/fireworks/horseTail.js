import {
  If,
  cos,
  exp,
  float,
  floor,
  fract,
  int,
  max,
  mix,
  sin,
  smoothstep,
  step,
  uint,
  vec3,
} from "three/tsl";
// One directional charge throws ropes of sparks across the sky. The drag
// integrator bends each rope down as it loses its initial sideways speed.
export default {
  variants: ["金鬃马尾", "双梢马尾", "银梳斜雨", "碎星流苏"],
  stars: 288,
  drag: 1.14,
  gravity: 2.62,
  life: 4.18,
  trail: 2.66,
  shape({
    star,
    noiseKey,
    base,
    gravity,
    paint,
    primary,
    honey,
    s,
    ash,
    copper,
    variant,
    secondary,
    delay,
    life,
    strand,
    dir,
    speed,
    tip,
    scatter,
    filament,
    glitter,
  }) {
    const rib = floor(star.div(12));
    const band = rib
      .add(0.21)
      .add(fract(rib.mul(0.755)).mul(0.58))
      .div(24);
    const az = rib.mul(2.39996).add(noiseKey);
    const side = step(0, base.x).mul(2).oneMinus();
    const reach = band.mul(0.67).add(0.34).toVar();
    const rise = float(0.81)
      .sub(band.mul(0.39).mul(band))
      .add(cos(az).mul(0.058))
      .toVar();
    const depth = sin(az).mul(0.39).toVar();
    gravity.mulAssign(band.mul(0.52).add(0.81));
    paint.assign(mix(primary, honey, s.x.mul(0.34)));
    ash.assign(mix(copper, honey, s.y.mul(0.27)));
    If(variant.equal(int(1)), () => {
      const upper = float(uint(rib).mod(uint(2))).toVar();
      reach.assign(band.mul(0.58).add(0.42).sub(upper.mul(0.14)));
      rise.assign(upper.mul(0.55).add(0.26).sub(band.mul(0.23)));
      depth.addAssign(upper.sub(0.5).mul(0.17));
      paint.assign(mix(secondary, primary, upper));
      ash.assign(mix(copper, paint, 0.46));
    });
    If(variant.equal(int(2)), () => {
      reach.assign(band.mul(0.72).add(0.28));
      rise.assign(
        band
          .mul(1.04)
          .add(-0.46)
          .add(sin(az.mul(1.8)).mul(0.11)),
      );
      reach.mulAssign(cos(az.mul(1.61)).mul(0.12).add(0.91));
      delay.addAssign(band.mul(0.32));
      paint.assign(mix(primary, vec3(0.89, 0.96, 1), 0.65));
      ash.assign(mix(paint, secondary, 0.27));
      life.mulAssign(0.86);
    });
    If(variant.equal(int(3)), () => {
      const tuft = floor(rib.div(3));
      reach.assign(tuft.mul(0.097).add(0.28));
      rise.assign(sin(tuft.mul(2.4)).mul(0.15).add(0.51));
      depth.assign(cos(tuft.mul(2.4)).mul(0.24));
      strand.mulAssign(0.63);
    });
    dir.assign(vec3(side.mul(reach), rise, depth).add(s.sub(0.5).mul(0.065)));
    speed.assign(
      s.y
        .mul(0.07)
        .add(0.89)
        .add(fract(rib.mul(0.56984)).mul(0.088)),
    );
    tip.mulAssign(0.93);
    scatter.mulAssign(0.55);
    filament.mulAssign(0.84);
    glitter.assign(1.85);
  },
  motion({ variant, q, s, coast, pos, id, radius, paint, heart, glitter }) {
    If(variant.equal(int(3)), () => {
      const opened = max(0, q.sub(1.02).sub(s.z.mul(0.43)));
      const flare = exp(
        opened.add(coast.mul(smoothstep(0, 0.06, opened))).mul(-2.7),
      ).oneMinus();
      pos.addAssign(
        vec3(s.x.sub(0.5), id.negate(), s.y.sub(0.5))
          .mul(radius)
          .mul(0.245)
          .mul(flare),
      );
      paint.assign(mix(paint, heart, flare));
      glitter.mulAssign(flare.mul(1.2).add(1));
    });
  },
  burn({ power, s, phase, variant, tint, secondary, hot }) {
    power.mulAssign(
      s.z
        .mul(0.33)
        .add(0.61)
        .mul(smoothstep(0.57, 1, phase).mul(0.53).oneMinus()),
    );
    If(variant.equal(int(0)).or(variant.equal(int(2))), () => {
      tint.assign(
        mix(tint, secondary, hot.mul(0.77).mul(smoothstep(0.62, 0.81, phase))),
      );
    });
  },
};
