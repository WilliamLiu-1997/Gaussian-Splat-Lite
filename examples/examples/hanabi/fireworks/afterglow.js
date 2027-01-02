import {
  If,
  cos,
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
  vec3,
} from "three/tsl";
// The glow follows the age of a star at emission. A shed grain keeps the
// colour it had then, even as its parent burns through a second layer.
export default {
  variants: ["霞芯返照", "双彩星霭", "金丝淬银", "绯雨藏星"],
  stars: 1064,
  drag: 1.38,
  gravity: 1.15,
  life: 3.04,
  trail: 0.98,
  shape({
    fadeStart,
    life,
    model,
    s,
    variant,
    id,
    speed,
    strand,
    filament,
    tip,
    paint,
    heart,
    ash,
    primary,
    copper,
    star,
    noiseKey,
    dir,
    secondary,
    honey,
    scatter,
    glitter,
    gravity,
  }) {
    fadeStart.assign(0.76);
    life.assign(model.w.mul(s.z.mul(0.19).add(0.85)));
    If(variant.equal(int(0)), () => {
      // A fine scatter of bright inner points holds while the outer
      // trajectories go quiet and then reappear at their moving tips.
      If(id.lessThan(0.29), () => {
        speed.mulAssign(sqrt(s.x).mul(0.35).add(0.17));
        strand.mulAssign(0.23);
        filament.assign(0);
        tip.mulAssign(1.33);
        paint.assign(heart);
      }).Else(() => {
        speed.mulAssign(s.x.mul(0.12).add(0.91));
        strand.mulAssign(1.21);
        ash.assign(mix(primary, copper, 0.48));
        tip.mulAssign(1.14);
      });
    })
      .ElseIf(variant.equal(int(1)), () => {
        // Thirty-eight loose tufts emerge from the same centre. The stars
        // in each tuft share a bearing, with a spread in speed and burn time.
        const tuft = floor(star.div(28));
        const bearing = tuft
          .mul(2.399963)
          .add(noiseKey)
          .add(fract(tuft.mul(0.618)).sub(0.5).mul(0.13));
        const altitude = tuft.add(0.5).div(19).sub(1);
        const breadth = sqrt(altitude.mul(altitude).oneMinus());
        const plume = vec3(
          breadth.mul(cos(bearing)),
          altitude,
          breadth.mul(sin(bearing)),
        );
        dir.assign(normalize(plume.add(s.sub(0.5).mul(0.31))));
        speed.assign(
          sqrt(id)
            .mul(0.51)
            .add(0.48)
            .add(sin(tuft.mul(4.36)).mul(0.085)),
        );
        paint.assign(
          mix(
            primary,
            secondary,
            step(0, plume.x.sub(plume.y.mul(0.37)).add(plume.z.mul(0.49))),
          ),
        );
        ash.assign(mix(paint, heart, 0.23));
        tip.mulAssign(1.18);
        filament.mulAssign(0.51);
        strand.mulAssign(0.56);
        life.mulAssign(0.93);
      })
      .ElseIf(variant.equal(int(2)), () => {
        // Fast, long gold needles cool from their roots outwards. The
        // shorter, sharper silver points travel in the gaps between them.
        If(id.lessThan(0.66), () => {
          speed.assign(s.x.mul(0.51).add(0.38));
          strand.mulAssign(0.19);
          filament.assign(0);
          paint.assign(vec3(0.83, 0.93, 1));
          ash.assign(paint);
          tip.mulAssign(1.16);
        }).Else(() => {
          speed.mulAssign(1.04);
          ash.assign(mix(honey, copper, 0.39));
          filament.mulAssign(1.68);
          strand.mulAssign(1.42);
          scatter.mulAssign(0.55);
          glitter.mulAssign(1.21);
        });
        life.mulAssign(0.9);
      })
      .Else(() => {
        // Long red streamers descend over a second fire that remains dark
        // through most of its ascent. The lighter points settle more slowly.
        If(id.lessThan(0.45), () => {
          speed.assign(sqrt(s.z).mul(0.43).add(0.5));
          dir.y.assign(dir.y.mul(0.73).add(0.24));
          gravity.mulAssign(1.97);
          strand.mulAssign(1.67);
          ash.assign(mix(primary, copper, 0.21));
          paint.assign(mix(primary, secondary, s.x));
        }).Else(() => {
          speed.assign(sqrt(s.x).mul(0.66).add(0.14));
          dir.y.addAssign(0.19);
          gravity.mulAssign(0.68);
          tip.mulAssign(1.29);
          strand.mulAssign(0.25);
          filament.assign(0);
          paint.assign(heart);
          ash.assign(mix(heart, honey, 0.41));
        });
      });
  },
  burn({
    variant,
    id,
    s,
    power,
    q,
    dir,
    tint,
    secondary,
    heart,
    hot,
    star,
    speed,
    copper,
    honey,
  }) {
    If(variant.equal(int(0)), () => {
      If(id.lessThan(0.29), () => {
        const coreTime = s.z.mul(0.52).add(0.39);
        power.mulAssign(
          smoothstep(coreTime, coreTime.add(0.14), q)
            .mul(1.08)
            .mul(smoothstep(1.17, 1.98, q).oneMinus()),
        );
      }).Else(() => {
        const returnTime = id.mul(0.41).add(1.12).add(dir.x.mul(0.15));
        const returnGlow = smoothstep(returnTime, returnTime.add(0.14), q);
        power.mulAssign(
          float(0.82)
            .sub(smoothstep(0.47, 0.79, q.add(s.z.mul(0.14))).mul(0.807))
            .add(returnGlow.mul(1.07)),
        );
        tint.assign(
          mix(tint, mix(secondary, heart, hot.mul(0.34)), returnGlow),
        );
      });
    })
      .ElseIf(variant.equal(int(1)), () => {
        const plumeTime = sin(floor(star.div(28)).mul(3.91))
          .mul(0.19)
          .add(0.33)
          .add(s.y.mul(0.23));
        power.mulAssign(
          smoothstep(plumeTime, plumeTime.add(0.19), q).mul(0.98).add(0.064),
        );
        tint.assign(
          mix(
            tint,
            heart,
            smoothstep(1.06, 1.53, q).mul(smoothstep(0.76, 0.99, speed)),
          ),
        );
      })
      .ElseIf(variant.equal(int(2)), () => {
        If(id.lessThan(0.66), () => {
          const flint = s.x.mul(0.41).add(0.59).add(s.z.mul(0.16));
          power.mulAssign(
            smoothstep(flint, flint.add(0.115), q)
              .mul(1.29)
              .mul(
                smoothstep(flint.add(0.43), flint.add(1.04), q)
                  .mul(0.67)
                  .oneMinus(),
              ),
          );
        }).Else(() => {
          tint.assign(mix(tint, secondary, smoothstep(0.62, 0.94, q).mul(hot)));
          power.mulAssign(smoothstep(0.94, 1.74, q).mul(0.77).oneMinus());
        });
      })
      .ElseIf(id.lessThan(0.45), () => {
        power.mulAssign(
          float(0.91).sub(
            smoothstep(1.06, 2.15, q.add(id.mul(0.27))).mul(0.78),
          ),
        );
        tint.assign(mix(tint, copper, smoothstep(0.9, 1.85, q).mul(0.53)));
      })
      .Else(() => {
        const hiddenTime = s.x
          .mul(0.53)
          .add(1.16)
          .sub(dir.y.mul(0.31))
          .add(s.z.mul(0.21));
        power.mulAssign(
          smoothstep(hiddenTime, hiddenTime.add(0.17), q).mul(1.19),
        );
        tint.assign(
          mix(
            tint,
            honey,
            smoothstep(1.92, 2.78, q).mul(s.y.mul(0.53).add(0.39)),
          ),
        );
      });
  },
};
