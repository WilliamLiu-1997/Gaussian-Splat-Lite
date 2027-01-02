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
  sin,
  smoothstep,
  sqrt,
  step,
  uint,
  vec2,
  vec3,
} from "three/tsl";
import { drop } from "../engine/shaders/drop.js";
import { sparkle } from "../engine/shaders/sparkle.js";

// Sydney 2019 colour fields and 2016 candy-coloured crackers / violet drops.
// The first break scatters light through irregular sectors on a sphere. The
// other two use 96 moving masses, each with a separate time of disintegration.
function fracture(q, s, dir) {
  return q.sub(s.x.mul(0.53).add(0.58).add(dir.y.mul(0.14)));
}
export default {
  variants: ["流彩琉璃", "糖彩爆星", "紫晶闪滴"],
  stars: 1344,
  drag: 1.38,
  gravity: 1.22,
  life: 2.97,
  trail: 0.68,
  shape({
    variant,
    dir,
    noiseKey,
    paint,
    primary,
    secondary,
    heart,
    s,
    id,
    speed,
    delay,
    ash,
    filament,
    tip,
    star,
    honey,
    gravity,
    life,
    strand,
    scatter,
  }) {
    If(variant.equal(int(0)), () => {
      const azC = dir.x
        .mul(2.56)
        .sub(dir.z.mul(1.71))
        .add(noiseKey.mul(0.017))
        .toVar();
      const colourC = sin(azC.add(dir.y.mul(2.76)))
        .add(cos(dir.y.mul(4.87).add(dir.z)).mul(0.75))
        .add(sin(dir.z.mul(4).sub(dir.x.mul(3))).mul(0.68))
        .toVar();
      paint.assign(
        mix(
          mix(primary, secondary, step(-0.38, colourC)),
          heart,
          step(0.56, colourC),
        ),
      );
      If(colourC.greaterThan(1.37), () => {
        paint.assign(vec3(0.97, 0.18, 0.037));
      });
      paint.assign(mix(paint, vec3(1, 0.85, 0.72), s.z.mul(0.095)));
      const emberC = step(0.83, id);
      speed.assign(s.x.mul(0.04).add(0.978).mul(emberC.mul(0.42).oneMinus()));
      delay.addAssign(emberC.mul(0.18));
      ash.assign(paint.mul(0.63));
      filament.mulAssign(0.32);
      tip.mulAssign(1.22);
    }).Else(() => {
      const packC = floor(star.div(14));
      const axisC = packC.add(0.5).div(48).sub(1);
      const azP = packC.mul(2.39996).add(noiseKey);
      const widthP = sqrt(axisC.mul(axisC).oneMinus());
      dir.assign(vec3(widthP.mul(cos(azP)), axisC, widthP.mul(sin(azP))));
      s.x.assign(fract(packC.mul(0.754877).add(noiseKey.mul(0.036))));
      s.z.assign(fract(packC.mul(0.569844).add(noiseKey.mul(0.061))));
      speed.assign(s.z.mul(0.28).add(0.69));
      delay.assign(s.z.mul(0.051));
      paint.assign(
        mix(mix(primary, secondary, step(0.31, s.z)), heart, step(0.69, s.z)),
      );
      ash.assign(mix(honey, paint, 0.37));
      If(variant.equal(int(2)), () => {
        dir.y.assign(dir.y.mul(0.69).add(0.33));
        gravity.mulAssign(2.41);
        speed.mulAssign(1.06);
        life.assign(s.y.mul(0.43).add(2.87));
        paint.assign(mix(primary, secondary, s.z.mul(0.65)));
        ash.assign(mix(primary, vec3(0.24, 0.05, 0.65), 0.51));
        strand.mulAssign(1.44);
        filament.mulAssign(0.58);
        scatter.mulAssign(0.63);
      });
    });
  },
  motion(particle) {
    const {
      variant,
      q,
      s,
      dir,
      star,
      angle,
      coast,
      pos,
      radius,
      paint,
      id,
      dustTime,
      tip,
    } = particle;
    If(variant.greaterThan(int(0)), () => {
      const tC = max(0, fracture(q, s, dir));
      const zC = float(uint(star).mod(uint(14)))
        .add(0.5)
        .div(7)
        .sub(1)
        .toVar();
      const jetsC = vec3(
        vec2(cos(angle), sin(angle)).mul(sqrt(zC.mul(zC).oneMinus())),
        zC,
      );
      const brakeC = exp(tC.mul(-3.33));
      const pathC = brakeC.oneMinus().add(
        brakeC
          .mul(3.33)
          .mul(coast)
          .mul(smoothstep(0, 0.052, tC)),
      );
      If(variant.equal(int(1)), () => {
        pos.addAssign(
          jetsC.mul(radius).mul(s.y.mul(0.073).add(0.083)).mul(pathC),
        );
        paint.assign(
          mix(paint, vec3(1, 0.85, 0.64), smoothstep(0.43, 1.17, tC).mul(s.y)),
        );
      }).Else(() => {
        pos.addAssign(
          jetsC.mul(radius).mul(s.y.mul(0.043).add(0.03)).mul(pathC),
        );
        drop(particle, tC, 1.56, id.mul(2.4).add(1.28), dustTime);
        tip.mulAssign(s.y.mul(0.23).add(1.18));
      });
    });
  },
  burn(particle) {
    const { variant, dir, id, tint, q, power, s, star, heart, hot } = particle;
    If(variant.equal(int(0)), () => {
      const crossC = dir.y
        .mul(0.37)
        .add(0.91)
        .add(dir.z.mul(0.26))
        .add(id.sub(0.5).mul(0.16));
      tint.assign(
        mix(tint, tint.yzx, smoothstep(crossC.sub(0.08), crossC.add(0.43), q)),
      );
      power.mulAssign(smoothstep(0.07, 0.64, q).mul(0.68).add(0.29));
    }).Else(() => {
      const hitC = fracture(q, s, dir);
      const headC = step(0.5, float(uint(star).mod(uint(14))))
        .oneMinus()
        .toVar();
      const glow = sparkle(
        particle,
        q.mul(s.y.mul(1.06).add(1.83)).add(id),
        0.48,
      );
      const scatterC = glow.mul(1.97).add(0.13).toVar();
      If(variant.equal(int(1)), () => {
        scatterC.addAssign(exp(abs(hitC.sub(s.y.mul(0.2))).mul(-7)).mul(1.4));
      }).Else(() => {
        tint.assign(mix(tint, heart, glow.mul(0.27).mul(hot)));
      });
      power.mulAssign(
        mix(
          headC.mul(1.57),
          scatterC,
          smoothstep(0, 0.14, hitC.sub(s.y.mul(0.068))),
        ),
      );
    });
  },
};
