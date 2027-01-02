import {
  If,
  cos,
  exp,
  float,
  floor,
  fract,
  max,
  mix,
  sin,
  smoothstep,
  sqrt,
  step,
  uint,
  vec2,
  vec3,
} from "three/tsl";

// Bright gold carriers split into small silver clusters. Only the carriers
// shed sparks. Their daughters share the same trajectory up to the split.
function split(q, s, dir) {
  return q.sub(s.x.mul(0.35).add(0.53).add(dir.y.mul(0.09)));
}
export default {
  sideOnly: true,
  variants: ["金引银簇"],
  stars: 648,
  drag: 1.57,
  gravity: 1.08,
  life: 2.49,
  trail: 0.75,
  shape({
    star,
    noiseKey,
    s,
    dir,
    delay,
    speed,
    tip,
    filament,
    life,
    model,
    fadeStart,
    paint,
    heart,
    primary,
    ash,
    copper,
  }) {
    const packet = floor(star.div(9));
    const leading = step(0.5, star.sub(packet.mul(9))).oneMinus();
    const zB = packet.add(0.5).div(36).sub(1);
    const turnB = packet.mul(2.399963).add(noiseKey);
    s.x.assign(fract(packet.mul(0.754878).add(noiseKey.mul(0.053))));
    s.z.assign(fract(packet.mul(0.56984).add(noiseKey.mul(0.093))));
    dir.assign(
      vec3(vec2(cos(turnB), sin(turnB)).mul(sqrt(zB.mul(zB).oneMinus())), zB),
    );
    delay.assign(s.z.mul(0.04));
    speed.assign(s.x.mul(0.084).add(0.79));
    tip.assign(leading.mul(0.53).add(1.17));
    filament.assign(leading.mul(1.14));
    life.assign(model.w.mul(s.z.mul(0.16).add(0.83).add(s.y.mul(0.034))));
    fadeStart.assign(0.8);
    paint.assign(mix(heart, primary, leading));
    ash.assign(mix(copper, primary, 0.4));
  },
  motion({ q, s, dir, star, angle, pos, radius, id }) {
    const openingB = max(0, split(q, s, dir));
    If(
      uint(star).mod(uint(9)).notEqual(uint(0)).and(openingB.greaterThan(0)),
      () => {
        const depthB = float(uint(star).mod(uint(9)))
          .sub(0.5)
          .mul(0.25)
          .sub(1);
        const sprayB = vec3(
          vec2(cos(angle), sin(angle)).mul(sqrt(depthB.mul(depthB).oneMinus())),
          depthB,
        );
        pos.addAssign(
          radius
            .mul(exp(openingB.mul(-4.4)).oneMinus())
            .mul(sprayB)
            .mul(id.mul(0.057).add(0.078)),
        );
      },
    );
  },
  burn({ q, s, dir, star, power, tint, heart, secondary }) {
    const ageB = split(q, s, dir);
    If(uint(star).mod(uint(9)).equal(uint(0)), () => {
      power.mulAssign(smoothstep(-0.05, 0.21, ageB).oneMinus());
    }).Else(() => {
      tint.assign(
        mix(heart, secondary, smoothstep(0.37, 0.97, ageB).mul(0.27)),
      );
      power.mulAssign(
        smoothstep(0, 0.08, ageB).mul(
          exp(max(ageB, 0).mul(-5)).mul(0.56).add(0.97),
        ),
      );
    });
  },
};
