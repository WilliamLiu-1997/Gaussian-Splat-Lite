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

// Fast, light stars hang above the opening curtain. Heavier breaks shed
// longer ribbons. The drag of each star also governs its detached grains.
export default {
  variants: ["浮光银丝", "金砂骤雨", "斜风雾锦", "绛霞流瀑"],
  stars: 696,
  drag: 1.31,
  gravity: 1.86,
  life: 3.12,
  trail: 1.61,
  shape({
    life,
    model,
    s,
    variant,
    coolingTail,
    speed,
    id,
    dir,
    gravity,
    tip,
    paint,
    primary,
    ash,
    heart,
    strand,
    filament,
    scatter,
    secondary,
    copper,
    honey,
    glitter,
    star,
    noiseKey,
    delay,
  }) {
    const sheen = vec3(0.85, 0.93, 1);
    life.assign(model.w.mul(s.z.mul(0.15).add(0.85)));
    If(variant.lessThan(int(2)), () => {
      coolingTail.assign(s.x.mul(0.33).add(0.34));
    });
    speed.mulAssign(s.x.mul(0.26).add(0.78));
    If(variant.equal(int(0)), () => {
      const fine = step(0.23, id);
      dir.y.assign(dir.y.mul(0.61).add(0.29));
      gravity.mulAssign(0.42);
      speed.mulAssign(float(1.03).sub(fine.mul(0.35).mul(s.z)));
      tip.mulAssign(fine.mul(0.28).add(0.89));
      paint.assign(mix(sheen, primary, fine.mul(0.73).mul(step(0.54, s.x))));
      ash.assign(mix(heart, sheen, 0.53));
      strand.mulAssign(float(0.94).sub(fine.mul(0.68)));
      filament.mulAssign(float(0.97).sub(fine.mul(0.83)));
      scatter.mulAssign(0.66);
    })
      .ElseIf(variant.equal(int(1)), () => {
        dir.y.assign(dir.y.mul(0.81).add(0.11));
        dir.x.mulAssign(1.09);
        gravity.mulAssign(s.z.mul(0.42).add(1.25));
        paint.assign(mix(primary, secondary, s.x.mul(s.x)));
        ash.assign(mix(copper, honey, s.y.mul(0.35).add(0.45)));
        glitter.mulAssign(1.97);
        strand.mulAssign(1.61);
        scatter.mulAssign(0.67);
        filament.mulAssign(1.25);
        tip.mulAssign(0.92);
      })
      .ElseIf(variant.equal(int(2)), () => {
        const tuft = floor(star.div(12));
        const bearing = noiseKey.add(tuft.mul(2.399963));
        const pitch = float(0.92).sub(
          fract(tuft.mul(0.37813).add(0.18)).mul(1.39),
        );
        const breadth = sqrt(pitch.mul(pitch).oneMinus());
        dir.assign(
          vec3(breadth.mul(cos(bearing)), pitch, breadth.mul(sin(bearing))).add(
            s.sub(0.5).mul(0.119),
          ),
        );
        dir.y.addAssign(dir.x.mul(0.25));
        speed.assign(
          fract(tuft.mul(0.75488)).mul(0.16).add(0.79).add(s.z.mul(0.12)),
        );
        strand.mulAssign(1.18);
        scatter.mulAssign(0.65);
        paint.assign(mix(primary, secondary, smoothstep(-0.54, 0.41, dir.z)));
        ash.assign(mix(sheen, paint, 0.39));
      })
      .Else(() => {
        const slow = step(0.62, id);
        dir.y.assign(dir.y.mul(0.64).add(0.32));
        dir.y.addAssign(slow.mul(0.41));
        speed.mulAssign(float(1.08).sub(slow.mul(0.54)));
        gravity.mulAssign(float(1.52).sub(slow.mul(1.07)));
        delay.addAssign(slow.mul(s.y.mul(0.21).add(0.18)));
        paint.assign(mix(secondary, primary, slow));
        ash.assign(mix(copper, primary, slow));
        strand.mulAssign(float(1.39).sub(slow.mul(0.87)));
        filament.mulAssign(float(1.19).sub(slow.mul(0.74)));
        tip.mulAssign(slow.mul(0.49).add(0.88));
      });
  },
  motion({ variant, paint, secondary, phase, pos, dir, advect, s, heart, id }) {
    If(variant.equal(int(1)), () => {
      paint.assign(mix(paint, secondary, smoothstep(0.48, 0.85, phase)));
    })
      .ElseIf(variant.equal(int(2)), () => {
        pos.x.addAssign(dir.y.mul(0.73).add(2.36).mul(advect));
        pos.z.subAssign(s.z.mul(0.65).add(1.34).mul(advect));
        paint.assign(mix(paint, heart, smoothstep(0.39, 0.84, phase)));
      })
      .ElseIf(variant.equal(int(3)).and(id.lessThan(0.62)), () => {
        paint.assign(mix(paint, heart, smoothstep(0.38, 0.64, phase)));
      });
  },
  burn(particle) {
    const { q, s, id, variant, phase, power } = particle;
    const glow = sparkle(
      particle,
      q.mul(s.y.mul(1.23).add(1.27)).add(id.mul(0.68)).add(s.z.mul(0.45)),
      0.54,
    );
    If(variant.equal(int(0)), () => {
      const catchSilk = smoothstep(0.22, 0.56, phase.add(s.z.mul(0.14)));
      power.mulAssign(mix(0.78, glow.mul(1.72).add(0.11), catchSilk));
    })
      .ElseIf(variant.equal(int(1)), () => {
        power.mulAssign(
          mix(0.83, glow.mul(1.74).add(0.18), smoothstep(0.29, 0.67, phase)),
        );
      })
      .ElseIf(variant.equal(int(2)), () => {
        power.mulAssign(glow.mul(0.49).add(0.66));
      })
      .ElseIf(id.greaterThanEqual(0.62), () => {
        power.mulAssign(
          smoothstep(0.37, 0.73, q).mul(glow.mul(0.43).add(0.86)),
        );
      })
      .Else(() => {
        power.mulAssign(
          mix(0.72, glow.mul(1.64).add(0.14), smoothstep(0.45, 0.78, phase)),
        );
      });
  },
};
