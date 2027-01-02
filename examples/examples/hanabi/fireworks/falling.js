import { If, abs, cos, int, mix, sin, smoothstep, step, vec3 } from "three/tsl";
import { sparkle } from "../engine/shaders/sparkle.js";
// Soft, loose points of light flutter down after a quick opening burst.
export default {
  variants: ["落叶", "长枝叶雨", "双翼飘落", "闪光飘雪"],
  stars: 560,
  drag: 1.89,
  gravity: 1.96,
  life: 4.06,
  trail: 0.43,
  shape({
    speed,
    s,
    dir,
    gravity,
    paint,
    primary,
    secondary,
    ash,
    variant,
    strand,
    delay,
  }) {
    speed.mulAssign(s.y.mul(0.31).add(0.66));
    dir.y.assign(dir.y.mul(0.49).add(0.21));
    gravity.mulAssign(s.x.mul(0.62).add(0.67));
    paint.assign(mix(primary, secondary, step(0.34, s.x)));
    ash.assign(paint);
    If(variant.equal(int(1)), () => {
      strand.mulAssign(3.1);
      dir.x.mulAssign(0.72);
    });
    If(variant.equal(int(2)), () => {
      dir.y.addAssign(abs(dir.x).mul(0.56));
    });
    If(variant.equal(int(3)), () => {
      delay.addAssign(s.x.mul(0.47));
      dir.y.mulAssign(1.64);
    });
  },
  motion({ q, coast, s, star, id, pos }) {
    const waveF = q.add(coast).mul(s.y.mul(2.3).add(2.1)).add(star);
    const swayF = smoothstep(0.28, 1.92, q).mul(id.mul(0.77).add(0.43));
    pos.addAssign(
      swayF.mul(
        vec3(sin(waveF), sin(waveF.mul(2)).mul(0.19), cos(waveF).mul(0.63)),
      ),
    );
  },
  burn(particle) {
    const { power, star, q, s, variant, id } = particle;
    power.mulAssign(
      sin(star.add(q.mul(s.y.mul(2.6).add(4.1))))
        .mul(0.26)
        .add(0.69),
    );
    If(variant.equal(int(3)), () => {
      const glow = sparkle(
        particle,
        q.mul(s.y.mul(0.89).add(1.22)).add(id),
        0.74,
      );
      power.mulAssign(glow.mul(1.56).add(0.16));
    });
  },
};
