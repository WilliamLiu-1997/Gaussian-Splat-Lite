import {
  If,
  cos,
  cross,
  exp,
  float,
  floor,
  fract,
  int,
  max,
  mix,
  normalize,
  sin,
  smoothstep,
  sqrt,
  step,
  uint,
  vec2,
  vec3,
} from "three/tsl";

// Seventy-two comets fork into three streamers each. The second break
// sheds four grains from each moving streamer, with independent fuses.
// Both clocks use the emission time, so a spent trail never jumps outward.
function fuses({ star, s, variant, dir }) {
  const armF = floor(float(uint(star).mod(uint(12))).mul(0.25)).toVar();
  const seedF = fract(s.x.mul(7.31).add(armF.mul(0.618034)));
  const splitAtF = s.z.mul(0.47).add(0.53).toVar();
  If(variant.equal(int(1)), () => {
    splitAtF.addAssign(dir.y.mul(0.18).add(0.18));
  });
  If(variant.equal(int(2)), () => {
    splitAtF.subAssign(float(0.11).sub(s.x.mul(0.23)));
  });
  If(variant.equal(int(3)), () => {
    splitAtF.subAssign(0.27);
  });
  const shedAtF = splitAtF.add(0.26).add(seedF.mul(0.47)).toVar();
  return { armF, seedF, splitAtF, shedAtF };
}

export default {
  variants: ["流彩碎锋", "金丝坠珠", "层雷碎银", "余烬轻飘"],
  stars: 864,
  drag: 1.46,
  gravity: 1.24,
  life: 2.71,
  trail: 0.81,
  shape({
    star,
    s,
    noiseKey,
    dir,
    speed,
    delay,
    life,
    model,
    ash,
    primary,
    honey,
    scatter,
    variant,
    strand,
    gravity,
    paint,
    copper,
    filament,
  }) {
    const packetF = floor(star.div(12));
    s.x.assign(fract(packetF.mul(0.7548777).add(noiseKey.mul(0.0117))));
    s.z.assign(fract(packetF.mul(0.5698403).add(noiseKey.mul(0.0189))));
    const highF = packetF.add(0.5).div(36).sub(1);
    const azF = packetF.mul(2.399963).add(noiseKey).add(s.x.mul(0.24));
    const rimF = sqrt(highF.mul(highF).oneMinus());
    dir.assign(vec3(rimF.mul(cos(azF)), highF, rimF.mul(sin(azF))));
    speed.assign(s.x.mul(0.21).add(0.71));
    delay.assign(s.z.mul(0.024));
    life.assign(model.w.mul(s.y.mul(0.21).add(0.81)));
    ash.assign(mix(primary, honey, 0.52));
    scatter.mulAssign(0.65);
    If(variant.equal(int(1)), () => {
      dir.y.assign(highF.mul(0.65).add(0.31));
      strand.mulAssign(1.65);
      gravity.mulAssign(1.58);
      paint.assign(honey);
      ash.assign(copper);
    })
      .ElseIf(variant.equal(int(2)), () => {
        speed.mulAssign(sqrt(s.z).mul(0.72).add(0.44));
        strand.mulAssign(0.62);
        filament.mulAssign(0.74);
      })
      .ElseIf(variant.equal(int(3)), () => {
        speed.mulAssign(0.81);
        dir.y.assign(highF.mul(0.61).add(0.34));
        life.mulAssign(0.78);
        strand.mulAssign(0.51);
        filament.mulAssign(0.65);
      });
  },
  // The gold variant's fuse depends on the final, deflected direction.
  fuse(particle) {
    const { life, id, fadeStart } = particle;
    const { shedAtF } = fuses(particle);
    life.assign(max(life, shedAtF.add(1.2).add(id.mul(0.16))));
    fadeStart.assign(max(fadeStart, shedAtF.add(0.64).div(life)));
  },
  motion(particle) {
    const {
      q,
      dir,
      s,
      variant,
      pos,
      radius,
      coast,
      secondary,
      primary,
      star,
      paint,
      ash,
      honey,
      heart,
      id,
    } = particle;
    const { armF, seedF, splitAtF, shedAtF } = fuses(particle);
    const ageF = q.sub(splitAtF);
    const dustF = q.sub(shedAtF);
    If(ageF.greaterThan(0), () => {
      const tanF = normalize(vec3(dir.z.negate(), 0, dir.x)).toVar();
      const turnF = s.z
        .mul(6.283185)
        .add(armF.mul(2.094395))
        .add(seedF.mul(0.68));
      const kickF = tanF.mul(cos(turnF)).add(cross(dir, tanF).mul(sin(turnF)));
      const forkF = dir
        .mul(0.15)
        .add(kickF.mul(seedF.mul(0.18).add(0.11)))
        .toVar();
      If(variant.equal(int(1)), () => {
        forkF.assign(
          kickF.mul(0.105).add(vec3(0, float(-0.24).sub(seedF.mul(0.22)), 0)),
        );
      });
      If(variant.equal(int(2)), () => {
        forkF.assign(kickF.mul(0.12).add(dir.mul(0.058)));
      });
      If(variant.equal(int(3)), () => {
        forkF.assign(kickF.mul(0.15).add(dir.mul(0.19)));
      });
      const stopF = exp(ageF.mul(-2.29));
      pos.addAssign(
        radius.mul(forkF).mul(
          stopF.oneMinus().add(
            stopF
              .mul(2.29)
              .mul(coast)
              .mul(smoothstep(0, 0.059, ageF)),
          ),
        ),
      );
      // Only one existing tip in each group continues through a fork.
      // New tips light in their own colour. Let the old one cool into it.
      const branchInkF = mix(secondary, primary, step(0.68, seedF)).toVar();
      If(uint(star).mod(uint(12)).equal(uint(0)), () => {
        branchInkF.assign(mix(paint, branchInkF, smoothstep(0, 0.24, ageF)));
      });
      paint.assign(branchInkF);
      ash.assign(mix(paint, honey, 0.35));
      If(uint(star).mod(uint(4)).equal(uint(0)), () => {
        paint.assign(mix(paint, heart, smoothstep(-0.14, 0.14, dustF)));
      }).Else(() => {
        paint.assign(heart);
      });
      If(dustF.greaterThan(0), () => {
        const bearingF = id.mul(6.283185);
        const zF = s.y.mul(2).sub(1);
        const dustDirF = vec3(
          sqrt(max(0, zF.mul(zF).oneMinus())).mul(
            vec2(cos(bearingF), sin(bearingF)),
          ),
          zF,
        ).toVar();
        const driftF = float(0.066).toVar();
        If(variant.equal(int(1)), () => {
          dustDirF.y.subAssign(1.26);
        });
        If(variant.equal(int(2)), () => {
          driftF.assign(0.182);
        });
        If(variant.equal(int(3)), () => {
          driftF.assign(0.036);
        });
        const brakeF = exp(dustF.mul(-3.35));
        pos.addAssign(
          radius
            .mul(driftF)
            .mul(dustDirF)
            .mul(
              brakeF.oneMinus().add(
                brakeF
                  .mul(3.35)
                  .mul(coast)
                  .mul(smoothstep(0, 0.044, dustF)),
              ),
            ),
        );
      });
    });
  },
  burn(particle) {
    const { q, star, variant, s, power } = particle;
    const { splitAtF, shedAtF } = fuses(particle);
    const ageF = q.sub(splitAtF);
    const dustF = q.sub(shedAtF);
    const leadF = step(0.5, float(uint(star).mod(uint(12))))
      .oneMinus()
      .toVar();
    const midF = step(0.5, float(uint(star).mod(uint(4))))
      .oneMinus()
      .toVar();
    const lightF = mix(
      leadF.mul(1.77),
      midF.mul(1.19),
      smoothstep(0, 0.092, ageF),
    ).toVar();
    const glowF = exp(max(0, dustF).mul(-3.07)).mul(0.88).add(0.31).toVar();
    If(variant.equal(int(2)), () => {
      lightF.mulAssign(0.54);
      glowF.assign(
        exp(max(0, dustF.sub(s.y.mul(0.058))).mul(-6.31))
          .mul(2.125)
          .add(0.19),
      );
    });
    power.mulAssign(mix(lightF, glowF, smoothstep(0, 0.071, dustF)));
    If(variant.equal(int(3)), () => {
      power.mulAssign(step(0.49, s.z).oneMinus());
    });
  },
};
