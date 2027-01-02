import {
  If,
  abs,
  cos,
  floor,
  fract,
  int,
  mix,
  normalize,
  sin,
  smoothstep,
  sqrt,
  step,
  uint,
  vec3,
} from "three/tsl";
import { sparkle } from "../engine/shaders/sparkle.js";
// Gold charcoal threads travel in sheaves. The coloured cores only show
// through as the crown hangs, so the old grains stay gold above the tips.
export default {
  variants: ["彩先冠菊", "双重垂冠", "染分追冠", "银闪雨冠"],
  stars: 402,
  drag: 1.07,
  gravity: 1.66,
  life: 4.65,
  trail: 3.18,
  shape({
    star,
    noiseKey,
    dir,
    s,
    id,
    speed,
    drag,
    variant,
    gravity,
    strand,
    life,
    model,
    fadeStart,
    coolingTail,
    paint,
    honey,
    ash,
    copper,
    scatter,
    filament,
    glitter,
    tip,
  }) {
    // Six threads share a bearing, a burn rate and most of their wind.
    const sheaf = floor(star.div(6));
    const bearing = sheaf.mul(2.399963).add(noiseKey);
    const height = sheaf.add(0.5).div(33.5).oneMinus();
    const ringR = sqrt(height.mul(height).oneMinus());
    const axis = vec3(ringR.mul(cos(bearing)), height, ringR.mul(sin(bearing)));
    dir.assign(normalize(axis.add(s.sub(0.5).mul(id.mul(0.048).add(0.032)))));
    s.x.assign(
      mix(fract(sheaf.mul(0.754878).add(noiseKey.mul(0.037))), s.x, 0.24),
    );
    s.z.assign(
      mix(fract(sheaf.mul(0.56984).add(noiseKey.mul(0.081))), s.z, 0.17),
    );
    speed.assign(s.x.mul(0.121).add(0.858).add(s.y.mul(0.079)));
    drag.mulAssign(s.z.mul(0.13).add(0.91));
    If(
      variant.equal(int(1)).and(uint(sheaf).mod(uint(3)).equal(uint(0))),
      () => {
        speed.mulAssign(0.61);
        gravity.mulAssign(0.76);
        strand.mulAssign(0.74);
      },
    );
    If(variant.equal(int(2)), () => {
      dir.y.addAssign(abs(dir.x).mul(0.16));
      speed.mulAssign(abs(dir.x).mul(0.19).add(0.86));
    });
    If(variant.equal(int(3)), () => {
      dir.y.assign(dir.y.mul(0.55).add(0.45));
      gravity.mulAssign(1.23);
    });
    life.assign(model.w.mul(s.z.mul(0.27).add(0.805).add(height.mul(0.063))));
    fadeStart.assign(0.804);
    If(variant.equal(int(3)), () => {
      coolingTail.assign(s.y.mul(0.46).add(0.42));
    });
    paint.assign(mix(honey, vec3(1, 0.81, 0.42), s.y.mul(0.45)));
    ash.assign(mix(copper, honey, s.x.mul(0.31).add(0.26)));
    scatter.mulAssign(0.52);
    filament.mulAssign(id.mul(0.64).add(0.68));
    glitter.mulAssign(1.27);
    tip.mulAssign(0.86);
  },
  motion({ s, secondary, variant, speed, heart, dir, primary, paint, phase }) {
    const reveal = s.x.sub(0.5).mul(0.085).add(0.62).toVar();
    const coreInk = secondary.toVar();
    If(variant.equal(int(1)).and(speed.lessThan(0.7)), () => {
      reveal.subAssign(0.26);
      coreInk.assign(heart);
    });
    If(variant.equal(int(2)), () => {
      reveal.addAssign(dir.x.mul(0.134));
      coreInk.assign(
        mix(primary, secondary, step(0, dir.x.add(dir.z.mul(0.26)))),
      );
    });
    If(variant.equal(int(3)), () => {
      reveal.subAssign(0.11);
      coreInk.assign(vec3(0.85, 0.93, 1));
    });
    paint.assign(
      mix(
        paint,
        coreInk,
        smoothstep(reveal.sub(0.036), reveal.add(0.09), phase),
      ),
    );
  },
  burn(particle) {
    const { lane, power, phase, variant, q, s } = particle;
    If(lane.lessThan(1.5), () => {
      power.mulAssign(smoothstep(0.44, 0.69, phase).mul(0.87).add(0.47));
      If(variant.equal(int(3)), () => {
        const glow = sparkle(
          particle,
          q.mul(s.x.mul(0.83).add(1.74)).add(s.z),
          0.5,
        );
        power.mulAssign(
          mix(1, glow.mul(1.84).add(0.06), smoothstep(0.59, 0.7, phase)),
        );
      });
    }).Else(() => {
      power.mulAssign(smoothstep(0.6, 0.82, phase).mul(0.76).oneMinus());
    });
  },
};
