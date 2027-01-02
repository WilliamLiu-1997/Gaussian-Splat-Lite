import {
  If,
  cos,
  exp,
  float,
  floor,
  int,
  max,
  mix,
  normalize,
  sin,
  smoothstep,
  sqrt,
  step,
  vec2,
  vec3,
} from "three/tsl";
// Yodogawa ascending effects. Only these four cues carry small side breaks.
// They borrow slots in the existing launch trail and fade before the main break.
export function risingEffects({
  ornament,
  liftIndex,
  progress,
  liftDuration,
  gammaL,
  gainL,
  normL,
  tubeL,
  lift,
  windL,
  liftStyle,
  u,
  intensity,
  liftExposure,
  tint,
  honey,
  size,
  power,
  pos,
  copper,
  g,
}) {
  If(
    ornament
      .greaterThanEqual(int(0))
      .and(ornament.lessThan(int(4)))
      .and(liftIndex.greaterThanEqual(4))
      .and(liftIndex.lessThan(244)),
    () => {
      const unitN = liftIndex.sub(4);
      const groupN = floor(unitN.div(80));
      const grainN = unitN.sub(groupN.mul(80));
      // Fuse marks are fixed in flight. Each little break follows the
      // carrier briefly, even though its fragments shed speed rapidly.
      const releaseN = groupN
        .mul(0.214)
        .add(0.19)
        .add(groupN.mul(0.012).mul(groupN));
      const tickN = max(0, progress.sub(releaseN)).mul(liftDuration);
      const coastN = exp(gammaL.negate().mul(releaseN)).oneMinus();
      const alongN = gainL.mul(coastN).div(gainL.sub(1));
      const heightN = gainL.mul(coastN).sub(gammaL.mul(releaseN)).div(normL);
      const acrossN = mix(tubeL.xz, lift.xz, alongN).add(
        windL.mul(releaseN.sub(alongN)),
      );
      const originN = vec3(
        acrossN.x,
        mix(tubeL.y, lift.y, heightN),
        acrossN.y,
      ).toVar();
      const turnShellN = liftStyle.z.add(groupN.mul(0.69).mul(liftStyle.w));
      const azN = unitN.mul(2.399963).add(turnShellN);
      const deepN = grainN.add(0.5).div(40).sub(1);
      const rayN = vec3(
        vec2(cos(azN), sin(azN)).mul(sqrt(max(0, deepN.mul(deepN).oneMinus()))),
        deepN,
      ).toVar();
      // Keep the small flowers round, with slight scatter, a short
      // ignition interval, and individual cooling at the rim.
      rayN.assign(normalize(rayN.add(u.sub(0.5).mul(0.17))));
      const ageN = max(0, tickN.sub(u.z.mul(0.028))).toVar();
      intensity.assign(liftExposure);
      tint.assign(mix(honey, vec3(0.8, 0.89, 1), groupN.mul(0.47)));
      size.assign(u.x.mul(0.031).add(0.074));
      power.assign(
        u.y
          .mul(1.01)
          .add(0.38)
          .mul(smoothstep(0.15, u.x.mul(0.16).add(0.34), ageN).oneMinus()),
      );
      pos.assign(
        originN.add(
          rayN.mul(u.x.mul(1.03).add(3.49)).mul(exp(ageN.mul(-6.9)).oneMinus()),
        ),
      );
      If(ornament.equal(int(1)), () => {
        const bankN = floor(grainN.div(10));
        const turnN = bankN.mul(2.39996).add(groupN).add(turnShellN);
        rayN.assign(
          normalize(
            vec3(
              cos(turnN),
              sin(turnN).mul(0.43).add(0.18),
              sin(turnN.mul(1.37)),
            ).add(u.sub(0.5).mul(0.14)),
          ),
        );
        pos.assign(
          originN.add(
            rayN.mul(u.x.mul(3.1).add(4)).mul(exp(ageN.mul(-5.1)).oneMinus()),
          ),
        );
        tint.assign(
          mix(copper, honey, smoothstep(0.03, 0.34, ageN).oneMinus()),
        );
      })
        .ElseIf(ornament.equal(int(2)), () => {
          // Three small, localised white crackles. No full-frame flash.
          ageN.assign(max(0, tickN.sub(u.y.mul(0.05))));
          pos.assign(
            originN.add(rayN.mul(2.47).mul(exp(ageN.mul(-12)).oneMinus())),
          );
          power.assign(exp(ageN.mul(-13)).mul(1.38));
          tint.assign(vec3(0.87, 0.94, 1));
        })
        .ElseIf(ornament.equal(int(3)), () => {
          pos.assign(
            originN.add(rayN.mul(1.9).mul(exp(ageN.mul(-4)).oneMinus())),
          );
          pos.x.addAssign(ageN.mul(0.52));
          power.assign(
            smoothstep(0.38, 0.81, ageN)
              .oneMinus()
              .mul(0.93)
              .mul(step(4, grainN).oneMinus()),
          );
          tint.assign(mix(vec3(1, 0.041, 0.009), honey, groupN.mul(0.42)));
          size.assign(0.138);
        });
      const slipN = exp(ageN.mul(-6.8)).oneMinus().div(6.8);
      const speedN = gammaL
        .mul(gainL.mul(coastN.oneMinus()).sub(1))
        .div(normL.mul(liftDuration));
      pos.y.addAssign(
        lift.y
          .sub(tubeL.y)
          .mul(speedN)
          .mul(0.24)
          .mul(slipN)
          .sub(g.mul(ageN.sub(slipN)).div(6.8)),
      );
      const sideN = gammaL.mul(gainL).mul(coastN.oneMinus()).div(gainL.sub(1));
      const carryN = lift.xz
        .sub(tubeL.xz)
        .sub(windL)
        .mul(sideN)
        .add(windL)
        .mul(slipN.mul(0.27).div(liftDuration));
      pos.x.addAssign(carryN.x.add(u.z.mul(0.58).add(0.29).mul(ageN)));
      pos.z.addAssign(carryN.y);
      power.mulAssign(
        smoothstep(0, 0.039, ageN).mul(
          smoothstep(0.87, 0.997, progress).oneMinus(),
        ),
      );
    },
  );
}

export default {
  variants: ["升小花锦菊", "升分花银雨", "升电光彩星", "升置光月"],
  stars: 834,
  drag: 1.48,
  gravity: 1.04,
  life: 2.75,
  trail: 1.12,
  shape({
    id,
    speed,
    paint,
    primary,
    secondary,
    ash,
    honey,
    variant,
    s,
    dir,
    gravity,
    strand,
    filament,
    tip,
    heart,
    life,
    copper,
  }) {
    const insideN = step(0.69, id);
    speed.mulAssign(float(0.99).sub(insideN.mul(0.46)));
    paint.assign(mix(primary, secondary, insideN));
    ash.assign(mix(honey, paint, 0.37));
    If(variant.equal(int(1)), () => {
      speed.mulAssign(s.z.mul(0.45).add(0.66));
      dir.y.assign(dir.y.mul(0.82).add(0.12));
      gravity.mulAssign(2.12);
      strand.mulAssign(1.53);
      ash.assign(vec3(0.78, 0.83, 1));
    })
      .ElseIf(variant.equal(int(2)), () => {
        speed.assign(s.y.mul(0.046).add(0.97));
        strand.mulAssign(0.22);
        filament.mulAssign(0.11);
        tip.mulAssign(1.42);
        paint.assign(mix(primary, secondary, step(0.51, s.x)));
      })
      .ElseIf(variant.equal(int(3)), () => {
        If(id.greaterThan(0.97), () => {
          speed.mulAssign(0.54);
          gravity.mulAssign(0.27);
          tip.mulAssign(1.67);
          filament.mulAssign(0.14);
          paint.assign(heart);
          life.mulAssign(1.24);
        }).Else(() => {
          speed.assign(s.x.mul(0.14).add(0.92));
          life.mulAssign(0.63);
          ash.assign(mix(primary, copper, 0.68));
        });
      });
  },
  burn({ variant, tint, heart, phase, speed, id, power, q }) {
    If(variant.equal(int(0)), () => {
      tint.assign(
        mix(tint, heart, smoothstep(0.43, 0.62, phase).mul(step(0.72, speed))),
      );
    });
    If(variant.equal(int(3)).and(id.greaterThan(0.97)), () => {
      power.mulAssign(smoothstep(1, 1.47, q));
    });
  },
};
