import { If, mix, smoothstep } from "three/tsl";
import { sparkle } from "../engine/shaders/sparkle.js";

// Two breaks in the light along each spoke. The stars keep coasting through
// the dark intervals, leaving a fine band of red beyond a warm gold core.
export default {
  variants: ["金断锦红闪"],
  stars: 1136,
  drag: 1.93,
  gravity: 0.99,
  life: 2.26,
  trail: 0.82,
  shape({
    id,
    speed,
    s,
    paint,
    secondary,
    ash,
    copper,
    delay,
    tip,
    strand,
    primary,
    honey,
    scatter,
    filament,
    life,
  }) {
    If(id.lessThan(0.225), () => {
      speed.mulAssign(s.x.mul(0.15).add(0.32));
      paint.assign(secondary);
      ash.assign(copper);
      delay.addAssign(s.z.mul(0.31));
      tip.mulAssign(1.12);
      strand.mulAssign(1.18);
    }).Else(() => {
      speed.assign(s.x.mul(0.096).add(0.93));
      paint.assign(primary);
      ash.assign(honey);
      scatter.mulAssign(0.47);
      strand.mulAssign(1.26);
      filament.mulAssign(1.24);
      tip.mulAssign(1.29);
      life.assign(s.z.mul(0.37).add(1.82));
    });
  },
  burn(particle) {
    const {
      id,
      q,
      dir,
      s,
      power,
      primary,
      heart,
      hot,
      tint,
      copper,
      secondary,
    } = particle;
    If(id.greaterThanEqual(0.225), () => {
      const fuseR = q.add(dir.y.mul(0.098)).add(s.z.sub(0.5).mul(0.089));
      const coalR = smoothstep(0.26, 0.39, fuseR).oneMinus();
      const goldR = smoothstep(0.44, 0.52, fuseR).mul(
        smoothstep(0.645, 0.754, fuseR).oneMinus(),
      );
      const rubyR = smoothstep(0.84, 1.01, fuseR.sub(s.y.mul(0.093)));
      const glow = sparkle(
        particle,
        q.mul(s.z.mul(1.3).add(2.04)).add(id),
        0.49,
      );
      // Hot red flecks are carried past the second gold break.
      power.mulAssign(mix(1, glow.mul(1.95).add(0.21), rubyR));
      const edgeR = mix(primary, heart, glow.mul(0.18).mul(hot));
      tint.assign(mix(mix(copper, secondary, hot), edgeR, rubyR));
      power.mulAssign(
        coalR.mul(0.76).add(0.013).add(goldR.mul(1.11)).add(rubyR.mul(1.27)),
      );
    }).Else(() => {
      power.mulAssign(smoothstep(0.37, 0.85, q).mul(0.91).add(0.19));
    });
  },
};
