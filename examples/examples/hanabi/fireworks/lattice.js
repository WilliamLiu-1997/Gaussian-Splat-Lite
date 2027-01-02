import {
  If,
  float,
  floor,
  fract,
  int,
  mix,
  round,
  smoothstep,
  step,
  uint,
  vec3,
} from "three/tsl";
// Long narrow paired comets cross neighbours to form open lacework.
export default {
  ground: true,
  stars: 168,
  drag: 0.54,
  gravity: 0.64,
  life: 2.56,
  trail: 2.14,
  variants: ["对射交叉", "双层菱网", "梭形编织", "飞燕双翼"],
  shape({
    base,
    span,
    star,
    delay,
    variant,
    noiseKey,
    dir,
    radius,
    s,
    gravity,
    speed,
    life,
    paint,
    primary,
    secondary,
    ash,
    copper,
    scatter,
    filament,
    tip,
  }) {
    const axis = round(base.x.div(span.mul(0.978)).add(2.5))
      .sub(2.5)
      .toVar();
    const pair = floor(star.div(14));
    const side = float(uint(pair).mod(uint(2)))
      .mul(2)
      .sub(1)
      .toVar();
    const rank = floor(pair.div(2));
    const run = float(0.97).toVar();
    const rise = float(26).toVar();
    base.x.assign(axis.add(rank.sub(2.5).mul(0.03)).mul(span));
    delay.assign(rank.mul(0.24));
    If(variant.equal(int(1)), () => {
      base.x.assign(
        span.mul(
          axis.add(
            float(uint(rank).mod(uint(3)))
              .sub(1)
              .mul(0.32),
          ),
        ),
      );
      run.assign(0.67);
      rise.assign(step(3, rank).mul(5).add(22));
      delay.assign(step(3, rank).mul(0.8));
    })
      .ElseIf(variant.equal(int(2)), () => {
        base.x.assign(span.mul(axis.add(side.mul(rank.mul(0.042).add(0.18)))));
        run.assign(-1.07);
        rise.assign(29);
        delay.assign(float(5).sub(rank).mul(0.205));
      })
      .ElseIf(variant.equal(int(3)), () => {
        run.assign(rank.mul(0.168).add(0.17));
        rise.assign(float(29).sub(rank.mul(2.47)));
        delay.assign(rank.mul(0.114));
      });
    const fuseL = fract(noiseKey.mul(0.171).add(pair.mul(0.754878)));
    // Two staggered rows of crossing comets. As they slow, the tails
    // roll over under gravity instead of tracing a rigid diagonal.
    dir.assign(
      vec3(
        side.mul(span).mul(run),
        rise.add(fuseL.sub(0.5).mul(1.9)),
        side.mul(fuseL.mul(3.6).add(1.7)),
      ).div(radius.mul(0.72)),
    );
    dir.addAssign(s.sub(0.5).mul(0.023));
    gravity.assign(fuseL.mul(0.32).add(2.26));
    speed.assign(s.z.mul(0.064).add(0.957));
    delay.addAssign(s.y.mul(0.023).add(fuseL.mul(0.048)));
    life.mulAssign(fuseL.mul(0.2).add(0.86));
    paint.assign(mix(primary, secondary, step(0, side)));
    ash.assign(mix(paint, copper, 0.23));
    scatter.assign(0.47);
    filament.assign(0.89);
    tip.assign(0.84);
  },
  burn({ phase, tint, honey, lane, power, u }) {
    const lateL = smoothstep(0.64, 0.94, phase);
    tint.assign(mix(tint, honey, lateL.mul(0.41)));
    If(lane.greaterThan(1.5), () => {
      power.mulAssign(lateL.mul(step(0.45, u.x)).oneMinus());
    });
  },
};
