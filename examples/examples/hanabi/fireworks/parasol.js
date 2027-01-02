import {
  If,
  cos,
  float,
  floor,
  fract,
  int,
  mix,
  sin,
  smoothstep,
  sqrt,
  step,
  vec3,
} from "three/tsl";
import { sparkle } from "../engine/shaders/sparkle.js";

export default {
  variants: ["银伞碎雷", "金棕红穗", "双檐流苏", "孔雀伞"],
  stars: 1040,
  drag: 1.14,
  gravity: 1.77,
  life: 3.84,
  trail: 1.37,
  shape({
    id,
    star,
    noiseKey,
    s,
    variant,
    dir,
    paint,
    primary,
    ash,
    honey,
    gravity,
    strand,
    scatter,
    speed,
    heart,
    secondary,
    filament,
    life,
  }) {
    If(id.greaterThan(0.31), () => {
      const rib = floor(star.div(32)).mul(2.39996).add(noiseKey).toVar();
      const pitch = s.x.mul(0.95).add(s.z.mul(0.05));
      const rim = sqrt(pitch).mul(0.69).add(0.34).toVar();
      const vault = float(0.68).sub(pitch.mul(0.73).mul(pitch)).toVar();
      If(variant.equal(int(1)), () => {
        rib.assign(floor(star.div(87)).mul(2.39996).add(noiseKey));
        vault.addAssign(0.21);
      });
      If(variant.equal(int(2)), () => {
        vault.addAssign(step(0.57, s.y).mul(0.36).sub(0.15));
        rim.mulAssign(step(0.57, s.y).mul(0.29).oneMinus());
      });
      If(variant.equal(int(3)), () => {
        rib.assign(fract(star.mul(0.016)).mul(2.24).add(0.46));
        vault.assign(sin(rib).mul(rim));
      });
      dir.assign(
        vec3(cos(rib).mul(rim), vault, sin(rib).mul(rim)).add(
          s.sub(0.5).mul(0.037),
        ),
      );
      If(variant.equal(int(3)), () => {
        dir.z.mulAssign(0.25);
      });
      paint.assign(primary);
      ash.assign(mix(primary, honey, 0.12));
      gravity.mulAssign(pitch.mul(1.15).add(0.72));
      strand.mulAssign(1.49);
      scatter.mulAssign(0.58);
    }).Else(() => {
      speed.mulAssign(0.34);
      dir.y.addAssign(0.33);
      strand.mulAssign(0.22);
      paint.assign(heart);
      ash.assign(secondary);
      filament.mulAssign(0.19);
      life.mulAssign(0.74);
    });
  },
  burn(particle) {
    const { id, q, s, power, variant, hot, tint, secondary } = particle;
    If(id.lessThanEqual(0.31), () => {
      const glow = sparkle(
        particle,
        q.mul(s.x.mul(1.27).add(2.42)).add(s.y),
        0.38,
      );
      power.mulAssign(
        glow
          .mul(2.51)
          .add(0.024)
          .mul(smoothstep(0.61, 1.12, q))
          .mul(smoothstep(1.61, 2.31, q).oneMinus()),
      );
    }).ElseIf(variant.notEqual(int(0)), () => {
      const late = hot
        .mul(smoothstep(0.97, 1.43, q))
        .mul(smoothstep(0.47, 0.76, s.x));
      tint.assign(mix(tint, secondary, late));
      power.mulAssign(late.mul(0.53).add(1));
    });
  },
};
