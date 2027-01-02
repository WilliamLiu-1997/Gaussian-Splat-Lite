import {
  If,
  cos,
  cross,
  exp,
  float,
  floor,
  fract,
  int,
  mix,
  normalize,
  sign,
  sin,
  smoothstep,
  sqrt,
  step,
  uint,
  vec2,
  vec3,
} from "three/tsl";
// Opposing silver jets on each moving star. The nozzles turn, while each
// detached spark continues in the direction the nozzle faced at release.
export default {
  variants: ["银梭散舞", "斜环飞银", "垂旋银雨", "双层旋翼"],
  stars: 128,
  drag: 1.36,
  gravity: 1.51,
  life: 2.86,
  trail: 0.49,
  shape({
    star,
    noiseKey,
    s,
    dir,
    speed,
    delay,
    variant,
    gravity,
    life,
    model,
    paint,
    primary,
    heart,
    ash,
    secondary,
    scatter,
    glitter,
    filament,
  }) {
    const pair = floor(star.mul(0.5));
    const az = pair.mul(2.399963).add(noiseKey);
    const z = pair.add(0.5).div(32).sub(1);
    s.x.assign(fract(pair.mul(0.75488).add(noiseKey.mul(0.016))));
    s.z.assign(fract(pair.mul(0.56984).add(noiseKey.mul(0.091))));
    dir.assign(vec3(sqrt(z.mul(z).oneMinus()).mul(vec2(cos(az), sin(az))), z));
    speed.assign(s.x.mul(0.36).add(0.54));
    delay.assign(s.z.mul(0.16));
    If(variant.equal(int(1)), () => {
      // Both jets stay attached to their star on the slightly uneven ring.
      dir.assign(
        vec3(
          cos(az),
          sin(az).mul(0.48).add(cos(az).mul(0.34)),
          sin(az).mul(0.77).add(s.z.sub(0.5).mul(0.062)),
        ),
      );
      speed.assign(s.z.mul(0.19).add(0.72));
    });
    If(variant.equal(int(2)), () => {
      dir.assign(
        vec3(
          s.z.mul(0.24).add(0.51).mul(cos(az)),
          z.mul(0.72).add(0.23),
          sin(az).mul(0.6),
        ),
      );
      gravity.mulAssign(1.71);
      delay.addAssign(z.oneMinus().mul(0.37));
    });
    If(variant.equal(int(3)), () => {
      dir.y.addAssign(sign(z).mul(0.31));
      speed.assign(s.z.mul(0.36).add(0.62));
      delay.addAssign(step(0, z).mul(0.46));
    });
    life.assign(model.w.mul(s.x.mul(0.27).add(0.81)));
    paint.assign(mix(primary, heart, s.x));
    ash.assign(mix(secondary, vec3(0.86, 0.94, 1), 0.81));
    scatter.assign(0.49);
    glitter.assign(1.32);
    filament.assign(1.48);
  },
  motion({ s, q, dir, star, pos, radius, coast, u }) {
    const spin = s.x.mul(6.28).add(
      s.z
        .mul(21)
        .add(17)
        .mul(exp(q.mul(-0.91)).oneMinus()),
    );
    const pole = normalize(vec3(dir.y.negate(), dir.x, 0)).toVar();
    const jet = pole
      .mul(cos(spin))
      .add(cross(normalize(dir), pole).mul(sin(spin)));
    const side = float(uint(star).mod(uint(2)))
      .mul(2)
      .sub(1);
    pos.addAssign(
      side
        .mul(jet)
        .mul(radius)
        .mul(coast)
        .mul(u.y.mul(0.37).add(1.16))
        .mul(smoothstep(0.05, 0.39, q.sub(s.x.mul(0.29)))),
    );
  },
  burn({ lane, power, q, s }) {
    If(lane.lessThan(1.5), () => {
      power.mulAssign(0.51);
    }).Else(() => {
      power.mulAssign(
        smoothstep(0.05, 0.39, q.sub(s.x.mul(0.29)))
          .mul(0.98)
          .add(0.08),
      );
    });
  },
};
