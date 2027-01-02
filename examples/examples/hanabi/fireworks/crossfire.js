import {
  If,
  cos,
  float,
  floor,
  fract,
  int,
  mix,
  sin,
  step,
  uint,
  vec3,
} from "three/tsl";
// Two overlapping volleys traced by narrow, opposing comets.
export default {
  variants: ["交叉齐射", "织锦", "双向追逐", "叠浪"],
  ground: true,
  stars: 135,
  drag: 0.56,
  gravity: 2.72,
  life: 2.57,
  trail: 1.4,
  shape({
    star,
    s,
    delay,
    speed,
    variant,
    base,
    radius,
    noiseKey,
    dir,
    gravity,
    life,
    paint,
    secondary,
    primary,
    ash,
    copper,
    filament,
    scatter,
    glitter,
  }) {
    const jet = floor(star.div(15));
    const side = float(uint(jet).mod(uint(2)))
      .mul(2)
      .sub(1)
      .toVar();
    const a = side
      .mul(jet.mul(0.07).add(0.28))
      .add(s.y.sub(0.5).mul(0.021))
      .toVar();
    delay.assign(jet.mul(0.145).add(s.z.mul(0.09)));
    speed.assign(s.x.mul(0.17).add(1.74));
    If(variant.equal(int(1)), () => {
      base.x.subAssign(side.mul(radius).mul(0.26));
      a.assign(side.mul(floor(jet.mul(0.5)).mul(0.09).add(0.34)));
      delay.mulAssign(0.27);
    });
    If(variant.equal(int(2)), () => {
      a.assign(side.mul(0.74).sub(jet.sub(4).mul(0.095)));
      delay.assign(floor(jet.mul(0.5)).mul(0.35).add(side.mul(0.11)).add(0.12));
    });
    If(variant.equal(int(3)), () => {
      a.assign(side.mul(sin(jet.mul(1.72)).mul(0.16).add(0.59)));
      speed.mulAssign(floor(jet.div(3)).mul(0.11).add(0.69));
      delay.assign(floor(jet.div(3)).mul(0.64).add(s.z.mul(0.08)));
    });
    // Opposing tubes pass in separate planes, visible from either bank.
    const fuseC = fract(jet.mul(0.61803).add(noiseKey.mul(0.131)));
    a.addAssign(s.x.sub(0.5).mul(0.022).add(fuseC.sub(0.5).mul(0.032)));
    dir.assign(
      vec3(
        sin(a),
        cos(a),
        side.mul(fuseC.mul(0.073).add(0.068)).add(s.z.sub(0.5).mul(0.039)),
      ),
    );
    delay.addAssign(fuseC.mul(0.055));
    speed.mulAssign(fuseC.mul(0.106).add(0.95));
    gravity.mulAssign(1.25);
    life.mulAssign(fuseC.mul(0.245).add(0.82));
    paint.assign(mix(secondary, primary, step(0, side)));
    ash.assign(mix(copper, paint, 0.4));
    filament.mulAssign(0.62);
    scatter.mulAssign(0.83);
    glitter.mulAssign(1.37);
  },
};
