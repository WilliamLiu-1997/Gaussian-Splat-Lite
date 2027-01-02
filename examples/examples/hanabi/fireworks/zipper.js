import {
  If,
  abs,
  cos,
  float,
  floor,
  fract,
  int,
  min,
  mix,
  round,
  sin,
  step,
  uint,
  vec3,
} from "three/tsl";
// Each small cluster is a single comet. The ignition front races along the bank.
export default {
  ground: true,
  stars: 192,
  drag: 0.66,
  gravity: 1.55,
  life: 1.97,
  trail: 1.45,
  variants: ["单向追光", "两翼合拢", "中开剪刀", "双梭交错"],
  shape({
    star,
    base,
    span,
    delay,
    variant,
    noiseKey,
    s,
    dir,
    speed,
    gravity,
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
    const slot = floor(star.div(8)).add(0.5).div(24);
    const axis = round(base.x.div(span.mul(0.978)).add(2.5))
      .sub(2.5)
      .toVar();
    const travel = axis.add(slot).add(2.5).div(6);
    const inward = step(0.5, travel).mul(2).oneMinus();
    const rake = float(0.46).toVar();
    delay.assign(travel.mul(1.95));
    If(variant.equal(int(1)), () => {
      rake.assign(inward.mul(0.53));
      delay.assign(min(travel, travel.oneMinus()).mul(3.48));
    })
      .ElseIf(variant.equal(int(2)), () => {
        rake.assign(
          inward.negate().mul(abs(travel.sub(0.5)).mul(0.53).add(0.21)),
        );
        delay.assign(abs(travel.sub(0.5)).mul(3.56));
      })
      .ElseIf(variant.equal(int(3)), () => {
        const passId = float(uint(star.div(8)).mod(uint(2))).toVar();
        rake.assign(mix(0.72, -0.72, passId));
        delay.assign(mix(travel, travel.oneMinus(), passId).mul(1.87));
      });
    base.x.assign(span.mul(axis.add(slot).sub(0.5)));
    const fuseZ = fract(
      noiseKey.mul(0.119).add(floor(star.div(8)).mul(0.754878)),
    );
    rake.addAssign(s.x.sub(0.5).mul(0.028).add(fuseZ.sub(0.5).mul(0.041)));
    dir.assign(
      vec3(
        sin(rake),
        cos(rake),
        fuseZ.sub(0.5).mul(0.16).add(s.x.sub(0.5).mul(0.041)),
      ),
    );
    speed.assign(
      s.z
        .mul(0.093)
        .add(1.74)
        .add(sin(travel.mul(37.7)).mul(0.15))
        .add(fuseZ.mul(0.096)),
    );
    delay.addAssign(s.y.mul(0.023).add(fuseZ.mul(0.025)));
    gravity.mulAssign(1.53);
    life.mulAssign(fuseZ.mul(0.32).add(0.81));
    paint.assign(mix(primary, secondary, step(0, sin(travel.mul(75.4)))));
    ash.assign(mix(copper, paint, 0.53));
    scatter.assign(0.76);
    filament.assign(0.8);
    tip.assign(1.08);
  },
};
