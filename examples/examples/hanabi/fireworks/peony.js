import { If, cos, float, int, mix, sin, step, vec3 } from "three/tsl";
import { colourChange, ringFinish } from "../engine/shaders/sparkle.js";

const pearl = colourChange(1.25, 1.81, 0.28);
const triple = colourChange(1.21, 1.77, 0.22);

// Bright pearls without persistent charcoal tails, plus a contrasting pistil.
export default {
  variants: ["牡丹", "染分牡丹", "三重牡丹", "珠帘"],
  stars: 234,
  drag: 1.52,
  gravity: 1.1,
  life: 2.25,
  trail: 0.31,
  firelight({ variant, inks: [outer, , core] }, age) {
    if (variant === 2) return triple.light(outer, core, age);
    if (variant === 0) return pearl.light(outer, core, age);
    if (variant === 3) return pearl.light(outer, core, age - 0.46);
  },
  shape(particle) {
    const {
      variant,
      model,
      speed,
      s,
      id,
      paint,
      secondary,
      primary,
      dir,
      heart,
      angle,
      h,
      delay,
      life,
      fadeStart,
      gravity,
      ash,
      tip,
      filament,
    } = particle;
    // The pearl curtain keeps its top-to-bottom sequence.
    If(variant.notEqual(int(3)), () => {
      ringFinish(particle, model.w, 0.76);
    });
    speed.assign(s.x.mul(0.032).add(0.984));
    If(id.lessThan(0.18), () => {
      speed.mulAssign(0.46);
      paint.assign(secondary);
    });
    If(variant.equal(int(1)).and(id.greaterThanEqual(0.18)), () => {
      paint.assign(
        mix(primary, secondary, step(0, dir.x.add(dir.y.mul(0.36)))),
      );
    });
    If(variant.equal(int(2)), () => {
      const shell = step(0.09, id).add(step(0.36, id));
      speed.assign(shell.mul(0.336).add(0.316).add(s.y.mul(0.024)));
      paint.assign(
        mix(mix(heart, secondary, step(1, shell)), primary, step(2, shell)),
      );
    });
    If(variant.equal(int(3)), () => {
      dir.assign(vec3(cos(angle), h.mul(0.68), sin(angle)));
      delay.assign(h.oneMinus().mul(0.46));
      life.assign(model.w);
      fadeStart.assign(0.86);
      gravity.mulAssign(1.45);
      speed.assign(0.77);
    });
    ash.assign(paint);
    tip.mulAssign(1.37);
    filament.assign(0);
  },
  burn({ variant, id, secondary, primary, heart, q, delay, tint, s }) {
    If(variant.equal(int(2)), () => {
      // The three layers change in succession, keeping their contrast.
      const ringP = step(0.09, id).add(step(0.36, id));
      const colourP = mix(
        mix(secondary, primary, step(1, ringP)),
        heart,
        step(2, ringP),
      );
      const chaseP = q.add(delay).add(float(2).sub(ringP).mul(0.17));
      tint.assign(mix(tint, colourP, triple.shader(chaseP, s)));
    }).ElseIf(variant.notEqual(int(1)), () => {
      // Keep the curtain's local delay. The smaller pistil warms first.
      const turnP = q.add(step(0.18, id).oneMinus().mul(0.09));
      tint.assign(mix(tint, heart, pearl.shader(turnP, s)));
    });
  },
};
