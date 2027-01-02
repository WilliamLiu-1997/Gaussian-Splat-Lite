import {
  If,
  abs,
  cos,
  exp,
  float,
  floor,
  fract,
  int,
  max,
  min,
  mix,
  round,
  sign,
  sin,
  smoothstep,
  step,
  uint,
  vec3,
} from "three/tsl";
// Paired, self-turning gerbs. The lateral impulse builds after take-off,
// loses thrust, then coasts. Detached grains retain their release tangent.
export default {
  ground: true,
  stars: 144,
  drag: 0.91,
  gravity: 2.95,
  life: 2.37,
  trail: 1.25,
  variants: ["唐草双卷", "盘龙上升", "垂蔓对叶", "卷云接力"],
  shape({
    star,
    base,
    span,
    delay,
    variant,
    dir,
    s,
    noiseKey,
    speed,
    radius,
    life,
    gravity,
    paint,
    primary,
    secondary,
    ash,
    copper,
    tip,
    filament,
    scatter,
  }) {
    const branch = floor(star.div(12));
    const rank = floor(branch.mul(0.5));
    const side = float(uint(branch).mod(uint(2)))
      .mul(2)
      .oneMinus()
      .toVar();
    const axis = round(base.x.div(span.mul(0.978)).add(2.5)).sub(2.5);
    const breadth = rank.mul(1.4).add(6).toVar();
    const liftY = float(42).sub(rank.mul(2.2)).toVar();
    delay.assign(rank.mul(0.144).add(abs(axis).sub(0.5).mul(0.22)));
    If(variant.equal(int(1)), () => {
      breadth.assign(1.7);
      liftY.assign(float(46).sub(rank));
      delay.assign(rank.mul(0.18).add(abs(axis).mul(0.07)));
    })
      .ElseIf(variant.equal(int(2)), () => {
        breadth.assign(float(12).sub(rank.mul(1.2)));
        liftY.assign(rank.mul(2.1).add(33));
        delay.assign(rank.mul(0.18));
      })
      .ElseIf(variant.equal(int(3)), () => {
        breadth.assign(6.5);
        liftY.assign(rank.mul(1.9).add(32));
        delay.assign(rank.mul(0.11).add(axis.add(2.5).mul(0.127)));
        side.assign(sign(axis).negate().mul(side.mul(0.67).add(0.87)));
      });
    dir.assign(
      vec3(
        side.mul(breadth).mul(min(1, span.div(24))),
        liftY.add(s.x.sub(0.5).mul(0.83)),
        rank.sub(2.5),
      ).div(32),
    );
    const fuseK = fract(noiseKey.mul(0.031).add(branch.mul(0.754878)));
    delay.addAssign(fuseK.mul(0.05));
    speed.assign(fuseK.mul(2.8).add(30.6).div(radius));
    life.mulAssign(fuseK.mul(0.27).add(0.84));
    gravity.mulAssign(1.21);
    paint.assign(mix(primary, secondary, step(0, side)));
    ash.assign(mix(paint, copper, 0.41));
    tip.assign(0.86);
    filament.assign(1.04);
    scatter.assign(0.62);
  },
  motion({ dir, q, coast, s, variant, pos, span }) {
    const spin = sign(dir.x);
    // Ease into the curl without a lateral kick at ignition.
    const arc = max(0, q.sub(0.32))
      .add(coast)
      .mul(smoothstep(0.32, 0.58, q));
    const turn = exp(arc.mul(-0.96)).oneMinus();
    const phi = turn.mul(dir.z.mul(13).add(9.2).add(s.x.sub(0.5).mul(0.47)));
    const curl = vec3(
      spin.mul(sin(phi)),
      cos(phi).oneMinus(),
      dir.z.mul(7).mul(sin(phi)),
    ).toVar();
    If(variant.equal(int(1)), () => {
      curl.assign(
        vec3(spin.mul(cos(phi.mul(1.73))), 0, spin.mul(sin(phi.mul(1.73)))),
      );
    });
    If(variant.equal(int(2)), () => {
      curl.assign(
        vec3(
          spin.negate().mul(sin(phi)),
          cos(phi).sub(1),
          spin.mul(0.68).mul(sin(phi)),
        ),
      );
    });
    If(variant.equal(int(3)), () => {
      curl.assign(
        vec3(
          spin.mul(cos(phi).oneMinus()),
          sin(phi),
          dir.z.mul(8).mul(cos(phi)),
        ),
      );
    });
    pos.addAssign(
      curl.mul(vec3(min(1, span.div(23)), 1, 1)).mul(turn.mul(5.1)),
    );
  },
  burn({ power, q }) {
    power.mulAssign(smoothstep(0.07, 0.36, q).mul(0.77));
  },
};
