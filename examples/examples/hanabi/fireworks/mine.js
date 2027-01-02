import {
  If,
  abs,
  cos,
  exp,
  float,
  floor,
  fract,
  int,
  max,
  mix,
  sign,
  sin,
  smoothstep,
  step,
  vec3,
} from "three/tsl";
// Dense low fountains open underneath the larger aerial shells.
export default {
  variants: ["花束", "双喷泉", "银柱", "星瀑"],
  ground: true,
  stars: 515,
  drag: 1.12,
  gravity: 3.06,
  life: 1.72,
  trail: 0.97,
  shape({
    s,
    delay,
    id,
    paint,
    primary,
    secondary,
    speed,
    variant,
    strand,
    gravity,
    star,
    noiseKey,
    dir,
    drag,
    life,
    ash,
    copper,
    glitter,
    tip,
  }) {
    const a = s.x.add(s.y).sub(1.0).mul(0.88).toVar();
    delay.assign(floor(id.mul(3)).mul(0.74).add(s.x.mul(0.12)));
    paint.assign(mix(primary, secondary, step(0.42, s.x)));
    speed.assign(s.z.mul(0.99).add(0.4));
    If(variant.equal(int(1)), () => {
      a.assign(sign(id.sub(0.5)).mul(0.36).add(a.mul(0.39)));
      delay.assign(
        floor(s.z.mul(2))
          .mul(0.89)
          .add(s.y.mul(0.35))
          .add(step(0.5, id).mul(0.3)),
      );
    });
    If(variant.equal(int(2)), () => {
      a.mulAssign(0.18);
      speed.mulAssign(1.29);
      delay.assign(id.mul(1.52));
      strand.mulAssign(1.45);
    });
    If(variant.equal(int(3)), () => {
      a.mulAssign(0.62);
      delay.assign(s.x.mul(0.25).add(step(0.63, id).mul(0.85)));
      speed.assign(s.z.mul(0.13).add(1.12));
      gravity.mulAssign(1.4);
    });
    const depthM = fract(star.mul(0.754878).add(noiseKey.mul(0.033))).sub(0.5);
    dir.assign(vec3(sin(a), cos(a), depthM.mul(0.65)));
    // The hot centre outruns the wider, softer spray at the edges.
    speed.mulAssign(
      float(1.09).sub(abs(depthM).mul(0.23)).sub(abs(a).mul(0.12)),
    );
    gravity.mulAssign(1.31);
    drag.mulAssign(s.y.mul(0.26).add(0.87));
    life.mulAssign(s.z.mul(0.36).add(0.76));
    ash.assign(mix(copper, paint, 0.19));
    glitter.assign(1.71);
    tip.mulAssign(0.92);
  },
  motion({ variant, q, pos, radius, s, coast }) {
    If(variant.equal(int(3)), () => {
      const carryM = max(0, q.sub(0.5));
      const brakeM = exp(carryM.mul(-2.83));
      pos.x.addAssign(
        radius
          .mul(s.z.sub(0.5))
          .mul(0.77)
          .mul(
            brakeM.oneMinus().add(
              brakeM
                .mul(2.83)
                .mul(coast)
                .mul(smoothstep(0, 0.06, carryM)),
            ),
          ),
      );
    });
  },
};
