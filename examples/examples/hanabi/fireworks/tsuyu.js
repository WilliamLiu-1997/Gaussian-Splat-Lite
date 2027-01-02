import { If, int, mix, pow, smoothstep, sqrt, step, vec3 } from "three/tsl";
// Hiroshima and Yodogawa: a final bead before extinction, a two-stage
// colour change, a coordinated core change and a shell shedding fine motes.
import { sparkle } from "../engine/shaders/sparkle.js";
export default {
  variants: ["双芯锦先红光露", "锦牡丹先二化", "变芯同刻换彩", "细波崩银"],
  stars: 1064,
  drag: 1.39,
  gravity: 1.28,
  life: 2.86,
  trail: 1.07,
  shape({
    s,
    paint,
    honey,
    ash,
    copper,
    speed,
    variant,
    id,
    secondary,
    heart,
    strand,
    filament,
    life,
    fadeStart,
    coolingTail,
    tip,
    primary,
    gravity,
    glitter,
    scatter,
  }) {
    const radiusT = s.y.mul(0.028).add(0.986);
    paint.assign(honey);
    ash.assign(copper);
    speed.assign(radiusT);
    If(variant.equal(int(0)), () => {
      speed.mulAssign(
        step(0.101, id).mul(0.32).add(0.29).add(step(0.343, id).mul(0.39)),
      );
      If(id.lessThan(0.343), () => {
        paint.assign(mix(secondary, heart, step(0.101, id)));
        ash.assign(paint);
        strand.mulAssign(0.36);
        filament.mulAssign(0.41);
      });
      life.assign(s.x.mul(0.08).add(2.66));
      fadeStart.assign(0.875);
      coolingTail.assign(s.z.mul(0.14).add(0.14));
    })
      .ElseIf(variant.equal(int(1)), () => {
        strand.mulAssign(0.17);
        filament.mulAssign(0.065);
        tip.mulAssign(1.38);
        fadeStart.assign(0.86);
        life.assign(s.z.mul(0.092).add(2.74));
      })
      .ElseIf(variant.equal(int(2)), () => {
        If(id.lessThan(0.31), () => {
          speed.mulAssign(0.46);
          strand.mulAssign(0.7);
        });
        paint.assign(mix(primary, secondary, step(0.31, id)));
        ash.assign(mix(copper, paint, 0.54));
        life.assign(s.z.mul(0.048).add(2.45));
        fadeStart.assign(0.86);
      })
      .Else(() => {
        speed.mulAssign(sqrt(s.x).mul(0.59).add(0.51));
        strand.mulAssign(1.91);
        gravity.mulAssign(1.83);
        ash.assign(vec3(0.72, 0.82, 1));
        paint.assign(primary);
        glitter.mulAssign(2.33);
        scatter.mulAssign(1.26);
        life.mulAssign(1.15);
      });
  },
  motion({ variant, q, dt, pos, u }) {
    If(variant.equal(int(3)), () => {
      const dustT = smoothstep(0.51, 1.05, q).mul(dt);
      pos.addAssign(u.sub(0.5).mul(dustT).mul(1.95));
      pos.y.subAssign(dustT.mul(0.53));
    });
  },
  burn(particle) {
    const {
      variant,
      id,
      tint,
      phase,
      s,
      hot,
      power,
      size,
      q,
      secondary,
      heart,
      delay,
      primary,
      u,
    } = particle;
    If(variant.equal(int(0)).and(id.greaterThanEqual(0.343)), () => {
      tint.assign(
        mix(tint, vec3(1, 0.016, 0.038), smoothstep(0.29, 0.5, phase)),
      );
      const beadAge = phase.add(s.y.sub(0.5).mul(0.047));
      const pearlT = smoothstep(0.804, 0.847, beadAge).mul(
        smoothstep(0.855, 1.052, beadAge).oneMinus(),
      );
      tint.assign(mix(tint, vec3(1, 0.71, 0.51), pearlT.mul(hot)));
      power.mulAssign(pearlT.mul(2.14).add(0.71));
      size.mulAssign(pearlT.mul(0.41).mul(hot).add(1));
    });
    If(variant.equal(int(1)), () => {
      const turnT = q.sub(s.z.sub(0.5).mul(0.18));
      tint.assign(
        mix(
          mix(tint, secondary, smoothstep(0.35, 0.85, turnT)),
          heart,
          smoothstep(1.16, 1.69, turnT),
        ),
      );
      power.mulAssign(smoothstep(1.27, 1.61, q).mul(0.48).add(0.84));
    });
    If(variant.equal(int(2)), () => {
      const normalT = smoothstep(
        0.89,
        1.36,
        q.add(delay).sub(s.z.sub(0.5).mul(0.08)),
      );
      tint.assign(mix(tint, mix(heart, primary, step(0.31, id)), normalT));
    });
    If(variant.equal(int(3)), () => {
      const glow = sparkle(
        particle,
        q.mul(s.z.mul(1.05).add(1.82)).add(id),
        0.41,
      );
      const fallingT = smoothstep(0.54, 1.36, q);
      tint.assign(mix(tint, vec3(0.83, 0.92, 1), fallingT));
      power.mulAssign(
        mix(
          0.66,
          glow.mul(1.76).add(0.061).add(pow(u.x, 5).mul(0.42)),
          fallingT,
        ),
      );
    });
  },
};
