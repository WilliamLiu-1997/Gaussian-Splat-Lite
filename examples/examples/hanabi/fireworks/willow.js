import {
  If,
  cos,
  int,
  max,
  mix,
  smoothstep,
  sqrt,
  step,
  vec3,
} from "three/tsl";
import { streamerBurn, streamerFlight } from "../engine/shaders/streamer.js";
// Long, sagging gold trails with delayed spark showers at the tips.
export default {
  variants: ["垂柳", "柳帘", "双层柳", "风中柳"],
  stars: 64,
  drag: 0.64,
  gravity: 2.94,
  life: 4.95,
  trail: 3.35,
  firelight({ pattern, inks }, age) {
    const glow = Math.min(1, age / pattern.life);
    const tips = Math.max(0, glow - 0.62);
    return {
      ink: [1, 0.84 - 0.27 * glow, 0.6 - 0.36 * glow].map(
        (c, i) => c + tips * (inks[1][i] - c),
      ),
    };
  },
  shape({
    dir,
    life,
    model,
    s,
    fadeStart,
    speed,
    delay,
    drag,
    paint,
    honey,
    ash,
    copper,
    glitter,
    scatter,
    filament,
    variant,
    h,
    angle,
    gravity,
    id,
  }) {
    // A downward lobe travels through the core while the upper stars
    // slow into a rounded arch. Keep the wide equatorial branches.
    dir.y.assign(dir.y.mul(0.81).add(-0.131));
    life.assign(model.w.mul(s.z.mul(0.35).add(0.76).add(dir.y.mul(0.048))));
    fadeStart.assign(0.82);
    speed.mulAssign(sqrt(s.z).mul(0.29).add(0.74));
    delay.addAssign(s.x.mul(0.058).mul(s.x));
    drag.mulAssign(s.x.mul(0.34).add(0.81));
    paint.assign(mix(honey, vec3(1, 0.81, 0.43), s.y.mul(0.51).add(0.28)));
    ash.assign(mix(copper, honey, s.z.mul(0.2)));
    glitter.assign(1.56);
    scatter.mulAssign(0.225);
    filament.mulAssign(1.23);
    If(variant.equal(int(1)), () => {
      // Fan the tips over a rounded arch so the opening has depth before
      // it settles into long parallel strands.
      const arch = sqrt(max(0, h.mul(h).oneMinus()));
      dir.assign(
        vec3(
          h.mul(s.x.mul(0.12).add(0.91)),
          arch.mul(0.68).add(0.13).add(s.z.sub(0.5).mul(0.26)),
          arch.mul(0.36).add(0.22).mul(cos(angle)),
        ),
      );
      speed.assign(s.y.mul(0.22).add(0.83));
      gravity.mulAssign(0.93);
      delay.addAssign(h.add(1).mul(0.39).add(s.z.mul(0.15)));
      filament.mulAssign(0.8);
    });
    If(variant.equal(int(2)), () => {
      const tier = step(0.46, id);
      speed.mulAssign(tier.mul(0.48).add(0.59));
      delay.addAssign(tier.oneMinus().mul(0.69));
      dir.y.addAssign(tier.oneMinus().mul(0.63));
      gravity.mulAssign(tier.mul(0.36).add(0.73));
    });
    If(variant.equal(int(3)), () => {
      dir.x.mulAssign(0.74);
      dir.y.addAssign(0.19);
    });
  },
  motion(particle) {
    const { pos, dir, advect, variant, s } = particle;
    streamerFlight(particle);
    pos.x.addAssign(dir.y.mul(0.54).add(dir.z.mul(0.27)).mul(advect));
    If(variant.equal(int(3)), () => {
      pos.x.addAssign(advect.mul(s.x.mul(0.48).add(1.94)));
      pos.z.subAssign(advect.mul(0.74));
    });
  },
  burn(particle) {
    const { power, phase, tint, secondary, hot } = particle;
    streamerBurn(particle);
    power.mulAssign(smoothstep(0.49, 1, phase).mul(0.31).oneMinus());
    tint.assign(mix(tint, secondary, hot.mul(smoothstep(0.64, 0.81, phase))));
  },
};
