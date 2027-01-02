import {
  If,
  cos,
  float,
  int,
  mix,
  normalize,
  sin,
  sqrt,
  step,
  vec2,
  vec3,
} from "three/tsl";
import { colourChange, ringFinish } from "../engine/shaders/sparkle.js";

const rim = colourChange(1.41, 1.99, 0.24);
const pistil = colourChange(0.96, 1.38, 0.14);
const chaseOffset = 0.34;

// Omagari 2020 no. 4. Three inner fires and an outer guard. Sample an
// complete sphere in each band, with one shared burn clock per layer.
export default {
  variants: ["三重芯", "银引橙梢", "追芯菊", "霓彩长引"],
  stars: 840,
  drag: 1.24,
  gravity: 1.03,
  life: 2.95,
  trail: 1.73,
  firelight({ variant, inks: [outer, , core] }, age) {
    const elapsed = variant === 2 ? age - chaseOffset : age;
    if (variant === 1)
      return rim.light([0.86, 0.94, 1], [1, 0.21, 0.02], elapsed);
    return rim.light(variant === 3 ? [0.26, 0.57, 0.94] : outer, core, elapsed);
  },
  shape(particle) {
    const {
      star,
      dir,
      angle,
      s,
      speed,
      variant,
      delay,
      model,
      scatter,
      paint,
      heart,
      secondary,
      primary,
      strand,
      glitter,
      ash,
      copper,
      filament,
    } = particle;
    const bandK = step(56, star).add(step(184, star)).add(step(408, star));
    const zK = star.add(0.5).div(28).sub(1).toVar();
    If(bandK.equal(1), () => {
      zK.assign(star.sub(55.5).div(64).sub(1));
    });
    If(bandK.equal(2), () => {
      zK.assign(star.sub(183.5).div(112).sub(1));
    });
    If(bandK.equal(3), () => {
      zK.assign(star.sub(407.5).div(216).sub(1));
    });
    dir.assign(
      normalize(
        vec3(
          sqrt(zK.mul(zK).oneMinus()).mul(vec2(cos(angle), sin(angle))),
          zK,
        ).add(s.sub(0.5).mul(0.041)),
      ),
    );
    speed.assign(
      bandK
        .mul(0.213)
        .add(0.183)
        .add(step(3, bandK).mul(0.178))
        .mul(s.x.mul(0.03).add(0.985)),
    );
    If(variant.equal(int(2)), () => {
      delay.addAssign(bandK.mul(0.27));
    });
    const finishK = model.w.toVar();
    If(variant.equal(int(2)), () => {
      finishK.subAssign(float(3).sub(bandK).mul(0.084));
    });
    ringFinish(particle, finishK, 0.62);
    scatter.mulAssign(0.52);
    paint.assign(mix(vec3(1, 0.84, 0.56), heart, step(1, bandK)));
    If(bandK.equal(2), () => {
      paint.assign(secondary);
    });
    If(bandK.equal(3), () => {
      paint.assign(primary);
      If(variant.equal(int(1)), () => {
        paint.assign(vec3(0.86, 0.94, 1));
      });
      If(variant.equal(int(3)), () => {
        paint.assign(
          mix(vec3(0.03, 0.91, 0.87), vec3(0.58, 0.09, 1), step(0.42, s.y)),
        );
        strand.mulAssign(1.34);
        glitter.mulAssign(1.63);
      });
    });
    ash.assign(mix(copper, paint, 0.74));
    strand.mulAssign(bandK.mul(0.22).add(0.38));
    filament.mulAssign(bandK.mul(0.226).add(0.29));
  },
  burn({ star, q, delay, variant, s, heart, tint, hot, secondary, primary }) {
    If(star.greaterThanEqual(408), () => {
      const elapsedK = q.add(delay).toVar();
      If(variant.equal(int(2)), () => {
        elapsedK.subAssign(chaseOffset);
      });
      const shiftK = rim.shader(elapsedK, s);
      const endK = heart.toVar();
      If(variant.equal(int(1)), () => {
        endK.assign(vec3(1, 0.21, 0.02));
      });
      tint.assign(mix(tint, endK.mul(hot.mul(0.36).add(0.64)), shiftK));
    }).ElseIf(variant.equal(int(0)).or(variant.equal(int(2))), () => {
      // Work outwards through the pistils. The travelling stars own the
      // colour transition, so earlier grains keep their old hue.
      const stepK = step(56, star).add(step(184, star));
      const waveK = q.add(delay).sub(stepK.mul(0.17));
      const nextK = mix(
        mix(heart, secondary, step(1, stepK)),
        primary,
        step(2, stepK),
      );
      tint.assign(
        mix(tint, nextK, pistil.shader(waveK, s).mul(hot.mul(0.48).add(0.52))),
      );
    });
  },
};
