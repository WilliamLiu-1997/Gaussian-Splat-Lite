import { If, int, mix, smoothstep, sqrt, vec3 } from "three/tsl";
import { sparkle } from "../engine/shaders/sparkle.js";
import { streamerBurn, streamerFlight } from "../engine/shaders/streamer.js";
// Thin silver branches. Older detached embers fall more slowly, tracing the crown.
export default {
  variants: ["银瀑长垂", "二重枝垂", "斜风细柳", "枝垂萤雨"],
  stars: 98,
  drag: 0.68,
  gravity: 3.01,
  life: 4.84,
  trail: 3.37,
  firelight({ pattern, inks }, age) {
    const tips = Math.max(0, Math.min(1, age / pattern.life) - 0.55);
    return {
      ink: [0.93, 0.95, 1].map(
        (c, i) => 0.82 * c + 0.18 * inks[0][i] + tips * (inks[1][i] - c),
      ),
    };
  },
  shape({
    dir,
    life,
    model,
    s,
    fadeStart,
    variant,
    coolingTail,
    drag,
    speed,
    id,
    delay,
    gravity,
    scatter,
    paint,
    primary,
    ash,
    honey,
    filament,
    tip,
    glitter,
  }) {
    dir.y.assign(dir.y.mul(0.79).add(0.004));
    life.assign(model.w.mul(s.y.mul(0.37).add(0.73).add(dir.y.mul(0.035))));
    fadeStart.assign(0.79);
    If(variant.equal(int(3)), () => {
      coolingTail.assign(s.y.mul(0.46).add(0.42));
    });
    drag.mulAssign(s.z.mul(0.17).add(1.01));
    speed.mulAssign(sqrt(s.x).mul(0.28).add(0.75));
    If(variant.equal(int(1)).and(id.lessThan(0.43)), () => {
      speed.mulAssign(0.59);
      delay.addAssign(0.45);
      gravity.mulAssign(1.29);
    });
    If(variant.equal(int(2)), () => {
      dir.x.subAssign(dir.y.sub(0.34).mul(0.14));
    });
    If(variant.equal(int(3)), () => {
      dir.y.subAssign(0.14);
      scatter.mulAssign(1.41);
    });
    paint.assign(mix(vec3(0.92, 0.95, 1), primary, s.y.mul(0.41).add(0.32)));
    ash.assign(mix(paint, honey, 0.11));
    scatter.mulAssign(0.28);
    filament.mulAssign(1.11);
    tip.mulAssign(0.84);
    glitter.mulAssign(1.36);
  },
  motion(particle) {
    const { pos, advect, dir, variant, s, u, dt, q } = particle;
    streamerFlight(particle);
    pos.x.addAssign(advect.mul(dir.y.mul(0.37).add(dir.z.mul(0.29))));
    If(variant.equal(int(2)), () => {
      pos.x.addAssign(dir.y.mul(0.64).add(1.82).mul(advect));
    });
    If(variant.equal(int(3)), () => {
      pos.addAssign(
        s
          .sub(0.5)
          .mul(1.23)
          .add(u.sub(0.5).mul(smoothstep(0, 0.42, dt)))
          .mul(smoothstep(1.74, 2.83, q)),
      );
    });
  },
  burn(particle) {
    const { tint, secondary, hot, phase, variant, q, s, id, history, power } =
      particle;
    streamerBurn(particle);
    tint.assign(mix(tint, secondary, hot.mul(smoothstep(0.57, 0.78, phase))));
    If(variant.equal(int(3)), () => {
      const glow = sparkle(
        particle,
        q.mul(s.x.mul(1.16).add(1.67)).add(id).add(history.mul(0.08)),
        0.49,
      );
      power.mulAssign(
        mix(1, glow.mul(2.17).add(0.062), smoothstep(1.49, 2.39, q)),
      );
    });
  },
};
