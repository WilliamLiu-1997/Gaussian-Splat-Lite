import {
  If,
  abs,
  dot,
  float,
  floor,
  int,
  mix,
  smoothstep,
  vec3,
} from "three/tsl";
import { ringFinish } from "../engine/shaders/sparkle.js";

// Time-shifted henka-giku. The colour boundary travels over a three-dimensional
// shell; earlier parts of the same radial streak retain their original ink.
export default {
  variants: ["天地换芯菊", "对开绞菊", "千筋带菊", "斜向追染菊"],
  stars: 846,
  drag: 1.16,
  gravity: 0.9,
  life: 3.28,
  trail: 1.61,
  shape(particle) {
    const { speed, s, model, scatter, variant, id, strand, filament } =
      particle;
    speed.assign(s.x.mul(0.032).add(0.985));
    ringFinish(particle, model.w, 0.65);
    scatter.assign(0.52);
    If(variant.equal(int(0)).and(id.lessThan(0.21)), () => {
      speed.mulAssign(0.47);
      strand.mulAssign(0.61);
    });
    If(variant.equal(int(1)), () => {
      strand.mulAssign(1.16);
    });
    If(variant.equal(int(2)), () => {
      filament.mulAssign(0.84);
    });
    If(variant.equal(int(3)), () => {
      speed.mulAssign(s.z.mul(0.09).add(0.95));
      strand.mulAssign(0.77);
    });
  },
  motion({
    dir,
    variant,
    id,
    q,
    s,
    primary,
    secondary,
    paint,
    heart,
    ash,
    copper,
  }) {
    const path = float(0.5).sub(dir.y.mul(0.46)).toVar();
    If(variant.equal(int(0)).and(id.lessThan(0.21)), () => {
      path.assign(path.oneMinus());
    });
    If(variant.equal(int(1)), () => {
      path.assign(abs(dir.x.mul(0.88).add(dir.y.mul(0.47))));
    });
    If(variant.equal(int(2)), () => {
      path.assign(floor(abs(dir.y).oneMinus().mul(7)).div(6));
    });
    If(variant.equal(int(3)), () => {
      path.assign(
        dot(dir, vec3(0.72, -0.54, 0.43))
          .mul(0.48)
          .add(0.5),
      );
    });
    const localAge = q.sub(path.mul(0.87)).sub(s.z.sub(0.5).mul(0.09));
    const tone = mix(primary, secondary, smoothstep(0.32, 0.84, localAge));
    paint.assign(mix(tone, heart, smoothstep(1.14, 1.7, localAge)));
    ash.assign(mix(copper, paint, smoothstep(0.18, 0.4, q).mul(0.83)));
  },
};
