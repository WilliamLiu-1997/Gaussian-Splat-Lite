import {
  If,
  cos,
  float,
  floor,
  fract,
  mix,
  sin,
  smoothstep,
  sqrt,
  vec2,
  vec3,
} from "three/tsl";
import { sparkle } from "../engine/shaders/sparkle.js";

// Heavy gold branches fall around a second, much shorter emerald break.
// Each branch has a different opening and terminal speed. Detached grains
// keep their gold light even when the moving star burns white at the tip.
export default {
  variants: ["翠芯金梢棕榈"],
  stars: 1216,
  drag: 1.22,
  gravity: 2.37,
  life: 3.69,
  trail: 2.35,
  shape({
    star,
    dir,
    angle,
    speed,
    s,
    delay,
    gravity,
    strand,
    filament,
    life,
    paint,
    secondary,
    heart,
    ash,
    tip,
    noiseKey,
    primary,
    copper,
    glitter,
    scatter,
  }) {
    If(star.lessThan(400), () => {
      const coreZ = star.add(0.5).div(200).sub(1);
      dir.assign(
        vec3(
          vec2(cos(angle), sin(angle)).mul(sqrt(coreZ.mul(coreZ).oneMinus())),
          coreZ,
        ),
      );
      speed.assign(s.x.mul(0.068).add(0.48));
      delay.addAssign(s.x.mul(0.09).add(0.49));
      gravity.mulAssign(0.41);
      strand.mulAssign(0.21);
      filament.mulAssign(0.39);
      life.assign(s.z.mul(0.48).add(1.63));
      paint.assign(mix(secondary, heart, s.z.mul(0.14)));
      ash.assign(secondary.mul(0.75));
      tip.mulAssign(1.34);
    }).Else(() => {
      const plumeJ = floor(star.sub(400).div(24));
      const azJ = plumeJ.mul(2.399963).add(noiseKey);
      const heightJ = fract(plumeJ.mul(0.56984).add(0.41)).mul(1.56).oneMinus();
      const widthJ = sqrt(heightJ.mul(heightJ).oneMinus());
      dir.assign(
        vec3(widthJ.mul(cos(azJ)), heightJ, widthJ.mul(sin(azJ))).add(
          s.sub(0.5).mul(0.068),
        ),
      );
      dir.y.addAssign(0.12);
      gravity.mulAssign(float(1.29).sub(heightJ.mul(0.26)));
      speed.assign(
        fract(plumeJ.mul(0.75488))
          .mul(0.25)
          .add(0.83)
          .mul(s.z.mul(0.078).add(0.968)),
      );
      paint.assign(primary);
      ash.assign(mix(copper, primary, 0.48));
      filament.mulAssign(1.14);
      glitter.mulAssign(1.27);
      life.assign(s.x.mul(0.75).add(2.77).add(heightJ.mul(0.38)));
      scatter.mulAssign(0.72);
    });
  },
  burn(particle) {
    const { star, q, s, id, tint, heart, hot, power } = particle;
    If(star.greaterThanEqual(400), () => {
      const glow = sparkle(
        particle,
        q.mul(s.z.mul(1.13).add(1.55)).add(id),
        0.52,
      );
      const frostJ = smoothstep(
        s.x.mul(0.48).add(1.18),
        s.x.mul(0.48).add(2.08),
        q,
      );
      tint.assign(
        mix(tint, mix(heart, vec3(1, 0.63, 0.19), 0.79), frostJ.mul(hot)),
      );
      power.mulAssign(mix(0.68, glow.mul(1.61).add(0.082), frostJ));
    });
  },
};
