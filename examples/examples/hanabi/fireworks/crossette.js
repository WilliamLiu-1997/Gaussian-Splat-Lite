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
  select,
  sin,
  smoothstep,
  sqrt,
  step,
  uint,
  vec2,
  vec3,
} from "three/tsl";

// Each parent breaks into four or eight stars in its own moving frame.
function rays(variant) {
  return select(variant.equal(int(1)), uint(8), uint(4));
}
function splitAge(q, s) {
  return q.sub(s.z.mul(0.32).add(0.74));
}

export default {
  variants: ["十字星", "八方星", "风车星", "垂星"],
  stars: 272,
  drag: 1.3,
  gravity: 1.16,
  life: 2.62,
  trail: 0.68,
  shape({
    variant,
    star,
    stars,
    noiseKey,
    s,
    delay,
    gravity,
    dir,
    speed,
    ash,
    primary,
  }) {
    const raysC = rays(variant);
    const branch = floor(star.div(float(raysC))).toVar();
    const z = branch
      .add(0.5)
      .mul(2)
      .mul(float(raysC))
      .div(stars)
      .sub(1)
      .toVar();
    const a = branch.mul(2.399963).add(noiseKey);
    s.x.assign(fract(branch.mul(0.754878).add(noiseKey.mul(0.0137))));
    s.z.assign(fract(sin(a).mul(143.17)));
    delay.assign(s.x.mul(0.026));
    If(variant.equal(int(3)), () => {
      delay.assign(fract(branch.mul(0.618)).mul(0.58));
      gravity.mulAssign(1.65);
    });
    dir.assign(
      vec3(sqrt(float(1.0).sub(z.mul(z))).mul(vec2(cos(a), sin(a))), z),
    );
    speed.assign(s.x.mul(0.15).add(0.65));
    ash.assign(primary);
  },
  motion({
    q,
    s,
    variant,
    star,
    dir,
    radius,
    extraVelocity,
    pos,
    coast,
    paint,
    secondary,
    ash,
    heart,
  }) {
    const subTime = splitAge(q, s);
    If(subTime.greaterThan(0), () => {
      const raysC = rays(variant);
      // Keep the split normal to its own parent, not the screen.
      const a = s.x
        .add(float(uint(star).mod(raysC)).div(float(raysC)))
        .mul(6.283185)
        .toVar();
      const spinC = float(0).toVar();
      If(variant.equal(int(2)), () => {
        const turnC = s.z.mul(1.26).add(1.53);
        const brakeC = exp(subTime.mul(-1.59));
        a.addAssign(turnC.mul(brakeC.oneMinus()));
        spinC.assign(turnC.mul(1.59).mul(brakeC));
      });
      const normalC = normalize(vec3(dir.y.negate(), dir.x, 0)).toVar();
      const rayC = normalC
        .mul(cos(a))
        .add(cross(dir, normalC).mul(sin(a)))
        .toVar();
      If(variant.equal(int(3)), () => {
        rayC.y.subAssign(1.09);
        rayC.mulAssign(0.73);
      });
      // The head follows the turning ray. A released grain departs on
      // its tangent and no longer rotates with the head.
      const armC = rayC.add(dir.mul(0.17)).toVar();
      const reachC = radius.mul(s.y.mul(0.09).add(0.21));
      const lengthC = reachC.mul(exp(subTime.mul(-2.9)).oneMinus());
      extraVelocity.addAssign(
        armC
          .mul(reachC.sub(lengthC).mul(2.9))
          .add(cross(dir, rayC).mul(spinC.mul(lengthC))),
      );
      pos.addAssign(armC.mul(lengthC).add(extraVelocity.mul(coast)));
      paint.assign(secondary);
      ash.assign(heart);
    });
  },
  burn({ variant, star, q, s, power, lane, tint, size }) {
    const raysC = rays(variant);
    const carrier = step(0.5, float(uint(star).mod(raysC)))
      .oneMinus()
      .toVar();
    const sinceC = splitAge(q, s);
    power.mulAssign(mix(carrier, 1, smoothstep(0, 0.055, sinceC)));
    If(lane.lessThan(1.5).and(carrier.greaterThan(0)), () => {
      const flashC = smoothstep(-0.013, 0, sinceC).mul(
        smoothstep(0, 0.049, sinceC).oneMinus(),
      );
      tint.assign(mix(tint, vec3(1, 0.89, 0.68), flashC));
      size.mulAssign(flashC.mul(0.48).add(1));
      power.mulAssign(flashC.mul(0.75).add(1));
    });
  },
};
