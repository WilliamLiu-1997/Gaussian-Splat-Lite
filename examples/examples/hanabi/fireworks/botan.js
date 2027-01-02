import { If, abs, cos, int, mix, sin, smoothstep, step, vec3 } from "three/tsl";
import { ringFinish } from "../engine/shaders/sparkle.js";

// Sakiwake peonies. The moving boundaries pass through a three-dimensional sphere.
export default {
  variants: ["双色斜分牡丹", "四分染牡丹", "薄彩混染", "流转三色带"],
  stars: 426,
  drag: 1.54,
  gravity: 0.95,
  life: 2.53,
  trail: 0.37,
  shape(particle) {
    const {
      model,
      dir,
      variant,
      s,
      paint,
      primary,
      secondary,
      heart,
      ash,
      speed,
      filament,
      tip,
    } = particle;
    ringFinish(particle, model.w, 0.73);
    const lineB = dir.x.mul(0.83).add(dir.y.mul(0.55)).toVar();
    If(variant.equal(int(1)), () => {
      lineB.mulAssign(dir.y.mul(0.83).sub(dir.x.mul(0.55)));
    });
    If(variant.equal(int(2)), () => {
      lineB.assign(
        dir.z
          .add(dir.x.mul(0.55))
          .add(sin(dir.y.mul(4.6)).mul(0.48))
          .add(s.z.sub(0.5).mul(0.23)),
      );
    });
    paint.assign(mix(primary, secondary, step(0, lineB)));
    If(variant.equal(int(2)), () => {
      paint.assign(
        mix(
          mix(paint, heart, smoothstep(0.19, 0.46, abs(lineB)).oneMinus()),
          vec3(1),
          0.14,
        ),
      );
    });
    ash.assign(paint);
    speed.assign(s.y.mul(0.028).add(0.986));
    filament.assign(0);
    tip.mulAssign(1.35);
  },
  burn({
    variant,
    dir,
    q,
    delay,
    s,
    tint,
    heart,
    primary,
    secondary,
    phase,
    power,
  }) {
    If(variant.equal(int(3)), () => {
      // Let the third colour fill the moving boundary on both sides.
      const band = sin(
        dir.y
          .mul(9)
          .add(dir.x.mul(0.91))
          .add(q.add(delay).mul(1.78))
          .add(s.z.sub(0.5).mul(0.18)),
      );
      tint.assign(
        mix(
          heart,
          mix(primary, secondary, step(0, band)),
          smoothstep(0.04, 0.76, abs(band)),
        ),
      );
    });
    If(variant.equal(int(0)), () => {
      tint.assign(
        mix(tint, heart, smoothstep(0.45, 0.62, phase.add(dir.y.mul(0.18)))),
      );
    });
    If(variant.equal(int(1)), () => {
      power.mulAssign(
        cos(q.mul(6.5).add(s.z.mul(0.14)))
          .mul(0.1)
          .add(0.9),
      );
    });
  },
};
