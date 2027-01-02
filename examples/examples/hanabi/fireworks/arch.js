import {
  If,
  abs,
  cos,
  float,
  floor,
  fract,
  int,
  mix,
  round,
  sin,
  smoothstep,
  step,
  uint,
  vec3,
} from "three/tsl";
// Sydney-style fans. Twelve banks overlap at their tips, each pointing
// along the local normal to the arch. All ignition points stay on the rail.
export default {
  ground: true,
  stars: 176,
  drag: 0.74,
  gravity: 1.34,
  life: 2.26,
  trail: 1.43,
  variants: ["拱顶日芒", "桥心花束", "双层拱冠", "拱端反卷"],
  shape({
    base,
    span,
    star,
    noiseKey,
    speed,
    variant,
    delay,
    gravity,
    dir,
    s,
    life,
    radius,
    paint,
    primary,
    secondary,
    ash,
    copper,
    tip,
    scatter,
    filament,
  }) {
    const axis = round(base.x.div(span.mul(0.978)).add(2.5))
      .sub(2.5)
      .toVar();
    const ray = floor(star.div(11));
    const localX = ray.add(0.5).div(16).sub(0.5);
    const bank = axis.add(localX).toVar();
    const reach = abs(bank).div(3).toVar();
    const rake = bank.mul(0.233).toVar();
    const tier = float(uint(ray).mod(uint(2))).toVar();
    const fuseA = fract(ray.mul(0.754878).add(noiseKey.mul(0.031)));
    speed.assign(1.1);
    If(variant.equal(int(0)), () => {
      const halfA = floor(ray.div(8));
      const fanA = ray.sub(halfA.mul(8)).sub(3.5).div(3.5);
      bank.assign(axis.add(halfA.sub(0.5).mul(0.48)).add(fanA.mul(0.029)));
      rake.assign(bank.mul(0.173).add(fanA.mul(0.69)));
      delay.assign(abs(bank).mul(0.54).div(3).add(abs(fanA).mul(0.081)));
      speed.assign(abs(fanA).mul(0.13).add(1.19));
      gravity.mulAssign(2.67);
    })
      .ElseIf(variant.equal(int(1)), () => {
        bank.assign(axis.add(localX.mul(0.1)));
        rake.assign(localX.mul(1.32).add(axis.mul(0.13)));
        delay.assign(abs(localX).mul(0.71));
      })
      .ElseIf(variant.equal(int(2)), () => {
        rake.addAssign(tier.sub(0.5).mul(0.16));
        speed.assign(tier.mul(0.62).add(0.74));
        delay.assign(tier.oneMinus().mul(0.83));
      })
      .ElseIf(variant.equal(int(3)), () => {
        rake.mulAssign(-1.11);
        delay.assign(reach.oneMinus().mul(1.31));
        speed.addAssign(reach.mul(0.62));
      });
    base.x.assign(bank.mul(span));
    rake.addAssign(fuseA.sub(0.5).mul(0.038));
    dir.assign(
      vec3(sin(rake), cos(rake), fuseA.sub(0.5).mul(0.18)).add(
        s.sub(0.5).mul(0.026),
      ),
    );
    delay.addAssign(fuseA.mul(0.049).add(s.x.mul(0.023)));
    speed.addAssign(fuseA.sub(0.36).mul(0.082).add(s.z.mul(0.08)));
    life.mulAssign(fuseA.mul(0.22).add(0.88));
    // The envelope of rising tips draws the arch above a level firing line.
    dir.y.addAssign(
      bank
        .mul(bank)
        .div(9)
        .oneMinus()
        .mul(11.3)
        .add(5.1)
        .div(radius.mul(speed)),
    );
    paint.assign(mix(primary, secondary, tier));
    ash.assign(mix(paint, copper, 0.48));
    tip.assign(0.87);
    scatter.assign(0.81);
    filament.assign(0.89);
  },
  burn({ phase, tint, honey, lane, power, u }) {
    // On the turn the white tips die before the last falling grains.
    const spentA = smoothstep(0.56, 0.93, phase);
    tint.assign(mix(tint, honey, spentA.mul(0.59)));
    If(lane.greaterThan(1.5), () => {
      power.mulAssign(mix(1, step(0.74, u.x).mul(2.7).add(0.21), spentA));
    });
  },
};
