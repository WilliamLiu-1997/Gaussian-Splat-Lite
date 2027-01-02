import {
  If,
  atan,
  int,
  mix,
  normalize,
  smoothstep,
  step,
  vec3,
} from "three/tsl";
import { incandescent, scintillate } from "../engine/shaders/sparkle.js";

export default {
  variants: ["闪星", "光波", "旋光", "迟闪"],
  stars: 680,
  drag: 1.37,
  gravity: 1.46,
  life: 3.42,
  trail: 0.59,
  firelight({ variant }, t) {
    if (variant !== 3) return;
    return { gain: 0.06 + 0.94 * Math.min(1, Math.max(0, (t - 0.71) / 0.62)) };
  },
  shape({
    speed,
    s,
    paint,
    secondary,
    primary,
    ash,
    tip,
    filament,
    strand,
    variant,
    dir,
    delay,
    id,
  }) {
    speed.mulAssign(s.y.mul(0.28).add(0.8));
    paint.assign(mix(secondary, primary, step(0.28, s.z)));
    ash.assign(paint);
    // White flashes cool almost to black before the next ignition.
    // Independent embers should not turn the gaps into a solid halo.
    tip.mulAssign(1.29);
    filament.mulAssign(0.36);
    strand.mulAssign(0.62);
    If(variant.equal(int(1)), () => {
      speed.assign(0.98);
      strand.mulAssign(0.44);
    });
    If(variant.equal(int(2)), () => {
      dir.assign(normalize(vec3(dir.xy, dir.z.mul(0.76))));
      strand.mulAssign(1.21);
    });
    If(variant.equal(int(3)), () => {
      speed.mulAssign(0.96);
      delay.addAssign(id.mul(0.11));
    });
  },
  burn(particle) {
    const { q, s, id, variant, dir, h, tint, power } = particle;
    const clockStar = q.mul(s.x.mul(1.45).add(1.72)).add(id).toVar();
    const startTime = s.z.mul(0.34).add(0.39).toVar();
    If(variant.equal(int(1)), () => {
      clockStar.assign(
        q.mul(s.x.mul(0.14).add(1.29)).add(dir.y.mul(1.41)).add(s.z.mul(0.28)),
      );
    });
    If(variant.equal(int(2)), () => {
      clockStar.assign(
        q
          .mul(1.23)
          .add(atan(dir.y, dir.x).mul(0.63662))
          .add(h.mul(0.54))
          .add(id.mul(0.32)),
      );
    });
    If(variant.equal(int(3)), () => {
      // An avalanche of delayed silver points breaking out of a dark shell.
      startTime.assign(
        dir.y.mul(0.16).add(0.79).add(s.x.mul(0.41)).add(id.mul(0.17)),
      );
      clockStar.assign(q.sub(startTime).mul(s.z.mul(1.14).add(1.54)));
      tint.assign(mix(tint, vec3(0.79, 0.91, 1), smoothstep(1.21, 2.4, q)));
      power.mulAssign(
        smoothstep(startTime.sub(0.08), startTime.add(0.065), q)
          .mul(0.972)
          .add(0.028),
      );
    });
    // Shell-wide waves disperse into isolated flashes as the stars fall.
    clockStar.addAssign(
      s.z
        .mul(0.37)
        .sub(0.19)
        .mul(smoothstep(1.4, 2.85, q)),
    );
    const glow = scintillate(particle, clockStar, 0.44);
    const light = smoothstep(startTime.sub(0.27), startTime.add(0.061), q);
    power.mulAssign(
      mix(0.83, s.y.mul(0.62).add(2.19).mul(glow).add(0.009), light),
    );
    incandescent(particle, glow, light);
  },
};
