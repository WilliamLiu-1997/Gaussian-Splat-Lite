import {
  If,
  abs,
  cos,
  float,
  floor,
  fract,
  int,
  max,
  mix,
  sin,
  smoothstep,
  step,
  uint,
  vec3,
} from "three/tsl";
// A shell bank sweeps from left to right (or in mirror image).
export default {
  variants: ["扇扫", "孔雀开屏", "合扇", "双层扇"],
  ground: true,
  stars: 110,
  drag: 0.61,
  gravity: 3.25,
  life: 2.44,
  trail: 1.41,
  shape({
    star,
    s,
    base,
    noiseKey,
    delay,
    speed,
    variant,
    id,
    spiral,
    strand,
    dir,
    life,
    gravity,
    span,
    paint,
    primary,
    secondary,
    ash,
    copper,
    tip,
    scatter,
    filament,
    glitter,
  }) {
    const jet = floor(star.div(10));
    const a = jet.sub(5).mul(0.153).add(s.x.sub(0.5).mul(0.029)).toVar();
    const signX = mix(1, -1, step(0, base.x));
    const fuseF = fract(jet.mul(0.56984).add(noiseKey.mul(0.113)));
    const chargeF = fract(
      jet.mul(0.67).add(fuseF.mul(0.51)).add(noiseKey.mul(0.217)),
    );
    // A shared aperture keeps the paired fans equally wide.
    a.mulAssign(0.95);
    delay.assign(jet.mul(0.091).add(s.y.mul(0.044)));
    speed.assign(
      s.z
        .mul(0.095)
        .add(1.731)
        .add(sin(jet.mul(1.15)).mul(0.039)),
    );
    If(variant.equal(int(1)), () => {
      delay.assign(abs(jet.sub(5)).mul(0.215).add(s.y.mul(0.04)));
      a.mulAssign(1.31);
      speed.mulAssign(
        float(uint(jet).mod(uint(2)))
          .mul(0.23)
          .add(0.81),
      );
    });
    If(variant.equal(int(2)), () => {
      delay.assign(
        float(5)
          .sub(abs(jet.sub(5)))
          .mul(0.19)
          .add(s.y.mul(0.04)),
      );
      speed.mulAssign(float(1.24).sub(abs(jet.sub(5)).mul(0.073)));
    });
    If(variant.equal(int(3)), () => {
      const tier = step(0.5, id);
      delay.assign(tier.mul(0.45).add(spiral.mul(0.28)));
      speed.mulAssign(tier.mul(0.42).add(0.64));
      a.mulAssign(float(1.32).sub(tier.mul(0.53)));
    });
    // Stagger the rake of the tubes in depth without moving the rail.
    a.addAssign(fuseF.sub(0.5).mul(0.029).add(chargeF.sub(0.5).mul(0.017)));
    speed.mulAssign(chargeF.mul(0.068).add(0.894));
    strand.mulAssign(fuseF.mul(0.34).add(0.71));
    delay.addAssign(fuseF.mul(0.027));
    dir.assign(
      vec3(
        signX.mul(sin(a)),
        cos(a),
        fuseF.sub(0.5).mul(0.14).add(s.z.sub(0.5).mul(0.049)),
      ),
    );
    life.mulAssign(fuseF.mul(0.15).add(0.886));
    gravity.mulAssign(s.y.mul(0.21).add(1.16));
    // A narrow battery still has room to rise above the firing line.
    dir.y.mulAssign(smoothstep(6, 18, span).oneMinus().mul(0.52).add(1));
    paint.assign(mix(primary, secondary, float(uint(jet).mod(uint(2)))));
    ash.assign(mix(copper, paint, 0.37));
    tip.mulAssign(1.08);
    scatter.mulAssign(1.03);
    filament.mulAssign(1.17);
    glitter.mulAssign(1.29);
  },
  burn({ phase, tint, copper, lane, chip, dt, power, u }) {
    const tailF = smoothstep(0.37, 0.9, phase);
    tint.assign(mix(tint, copper, tailF.mul(0.46)));
    If(lane.greaterThan(1.5), () => {
      const chipF = smoothstep(0.26, 0.82, chip);
      const ageF = max(tailF, smoothstep(0.11, 0.56, dt));
      power.mulAssign(
        mix(1, chipF.mul(1.6).mul(step(0.65, u.z)).add(0.097), ageF),
      );
    });
  },
};
