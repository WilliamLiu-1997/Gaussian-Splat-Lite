import {
  If,
  float,
  floor,
  int,
  mix,
  smoothstep,
  sqrt,
  step,
  uint,
  vec3,
} from "three/tsl";
import { incandescent, scintillate } from "../engine/shaders/sparkle.js";

// Double-coloured pointillism. Complementary layers alternate, clouds of
// sparks wander in phase inside a band, and the late break lingers.
export default {
  variants: ["绿橙交闪", "绿芯银点灭", "五芯碎银雨", "虹色返咲"],
  stars: 1380,
  drag: 1.34,
  gravity: 1.17,
  life: 4.11,
  trail: 0.67,
  shape({
    s,
    speed,
    paint,
    variant,
    strand,
    primary,
    secondary,
    delay,
    dir,
    heart,
    tip,
    filament,
    ash,
    honey,
    life,
    model,
  }) {
    const shellId = step(0.31, s.z);
    speed.assign(shellId.mul(0.36).add(0.63).mul(s.x.mul(0.045).add(0.98)));
    paint.assign(mix(vec3(0.075, 1, 0.22), vec3(1, 0.212, 0.017), shellId));
    If(variant.equal(int(1)), () => {
      paint.assign(mix(vec3(0.067, 0.95, 0.32), vec3(0.77, 0.88, 1), shellId));
      strand.mulAssign(shellId.mul(1.93).add(0.61));
    });
    If(variant.equal(int(2)), () => {
      const tier = floor(sqrt(s.z).mul(5.999));
      speed.assign(tier.add(1).mul(0.166).mul(s.x.mul(0.04).add(0.98)));
      paint.assign(
        mix(primary, secondary, step(0.5, float(uint(tier).mod(uint(2))))),
      );
      delay.addAssign(float(5).sub(tier).mul(0.063));
      strand.mulAssign(0.73);
    });
    If(variant.equal(int(3)), () => {
      speed.assign(s.z.mul(0.17).add(0.89));
      const washK = dir.x
        .mul(0.57)
        .add(dir.y.mul(0.72))
        .add(dir.z.mul(0.38))
        .add(s.x.sub(0.5).mul(0.22));
      paint.assign(
        mix(
          mix(heart, secondary, smoothstep(-0.39, -0.21, washK)),
          primary,
          smoothstep(0.18, 0.36, washK),
        ),
      );
    });
    tip.mulAssign(1.16);
    filament.mulAssign(0.21);
    ash.assign(mix(paint, honey, 0.24));
    life.assign(model.w.mul(s.y.mul(0.24).add(0.78)));
  },
  burn(particle) {
    const { id, q, s, variant, dir, speed, tint, power, phase } = particle;
    const ignition = id.mul(0.28).add(0.51).toVar();
    // First pulses read as complementary layers. Burn variation loosens
    // the synchronisation, leaving isolated glints late in the fall.
    const sparkleClock = q
      .sub(ignition)
      .mul(s.x.mul(0.19).add(1.29))
      .add(step(0.31, s.z).mul(0.49))
      .add(s.y.mul(0.094))
      .toVar();
    If(variant.equal(int(1)), () => {
      ignition.addAssign(dir.y.mul(0.28).add(s.y.mul(0.22)));
      sparkleClock.assign(
        q.sub(ignition).mul(s.y.mul(0.91).add(1.68)).add(id.mul(0.46)),
      );
    });
    If(variant.equal(int(2)), () => {
      ignition.assign(speed.mul(0.73).add(0.76).add(id.mul(0.33)));
      sparkleClock.assign(
        q.sub(ignition).mul(s.x.mul(1.01).add(1.89)).add(s.y.mul(0.41)),
      );
      tint.assign(
        mix(
          tint,
          vec3(0.91, 0.95, 1),
          smoothstep(ignition.sub(0.21), ignition.add(0.27), q),
        ),
      );
    });
    If(variant.equal(int(3)), () => {
      ignition.assign(float(1.36).sub(dir.y.mul(0.42)).add(s.y.mul(0.45)));
      sparkleClock.assign(
        q.sub(ignition).mul(s.x.mul(0.72).add(1.56)).add(id.mul(0.097)),
      );
      power.mulAssign(
        smoothstep(0.43, 0.89, q)
          .mul(0.978)
          .oneMinus()
          .add(smoothstep(ignition, ignition.add(0.072), q).mul(0.978)),
      );
      tint.assign(
        mix(
          tint,
          tint.zxy,
          smoothstep(ignition.sub(0.15), ignition.add(0.32), q),
        ),
      );
    });
    const glow = scintillate(particle, sparkleClock, 0.49);
    const glint = smoothstep(ignition.sub(0.11), ignition.add(0.13), q);
    const spentK = smoothstep(0.62, 0.86, phase);
    power.mulAssign(
      mix(0.67, float(1.94).sub(spentK.mul(0.57)).mul(glow).add(0.033), glint),
    );
    incandescent(particle, glow, glint);
  },
};
