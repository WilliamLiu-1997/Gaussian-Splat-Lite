import {
  If,
  cos,
  exp,
  float,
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
// Eight bunches of thin radial comets with separate forks in each bunch.
export default {
  variants: ["八方束光", "八方双叉", "长短十六方", "八方飞旋"],
  stars: 384,
  drag: 1.18,
  gravity: 1.18,
  life: 2.73,
  trail: 1.37,
  shape({
    star,
    noiseKey,
    s,
    speed,
    life,
    model,
    fadeStart,
    variant,
    delay,
    dir,
    paint,
    primary,
    secondary,
    ash,
    copper,
    filament,
  }) {
    const ray = floor(star.div(48));
    const sideH = float(uint(star).mod(uint(2))).toVar();
    const thetaH = ray.mul(0.785398).add(sin(noiseKey).mul(0.13)).toVar();
    const forkH = s.x.sub(0.5).mul(0.155).toVar();
    speed.assign(s.z.mul(0.204).add(0.826));
    life.assign(model.w.mul(s.x.mul(0.073).add(0.95)));
    fadeStart.assign(0.83);
    If(variant.equal(int(1)), () => {
      forkH.assign(sideH.sub(0.5).mul(0.32).add(forkH.mul(0.51)));
    });
    If(variant.equal(int(2)), () => {
      thetaH.addAssign(sideH.mul(0.392699));
      speed.mulAssign(sideH.mul(0.34).oneMinus());
      delay.addAssign(sideH.mul(0.17));
    });
    const pitchH = sin(thetaH.mul(3).add(noiseKey.mul(0.21))).mul(0.44);
    dir.assign(
      normalize(
        vec3(
          cos(thetaH.add(forkH)),
          sin(thetaH.add(forkH)),
          pitchH.add(s.y.sub(0.5).mul(0.16)),
        ),
      ),
    );
    If(variant.equal(int(3)), () => {
      const yawH = ray.mul(2.399963).add(noiseKey);
      const highH = ray.add(0.5).div(4).sub(1);
      const spanH = sqrt(highH.mul(highH).oneMinus());
      dir.assign(
        normalize(
          vec3(spanH.mul(cos(yawH)), highH, spanH.mul(sin(yawH))).add(
            s.sub(0.5).mul(0.19),
          ),
        ),
      );
      speed.mulAssign(
        fract(ray.mul(0.619).add(noiseKey.mul(0.07)))
          .mul(0.23)
          .add(0.81),
      );
    });
    paint.assign(mix(primary, secondary, step(0.6, sideH)));
    ash.assign(mix(copper, paint, 0.46));
    filament.mulAssign(0.84);
  },
  motion({ variant, s, q, dir, pos, distanceOut, radialSpeed, coast }) {
    If(variant.equal(int(3)), () => {
      const bend = s.z
        .mul(0.39)
        .add(0.43)
        .mul(exp(q.mul(-1.17)).oneMinus());
      const sideB = normalize(vec3(dir.z.negate(), 0, dir.x));
      pos.addAssign(
        distanceOut
          .add(radialSpeed.mul(coast))
          .mul(dir.mul(cos(bend).sub(1)).add(sideB.mul(sin(bend)))),
      );
    });
  },
  burn({ tint, heart, phase, s }) {
    tint.assign(
      mix(
        tint,
        heart,
        smoothstep(0.52, 0.84, phase.add(s.z.sub(0.5).mul(0.05))),
      ),
    );
  },
};
