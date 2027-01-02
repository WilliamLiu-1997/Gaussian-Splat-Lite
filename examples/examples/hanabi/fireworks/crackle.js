import {
  If,
  cos,
  exp,
  float,
  floor,
  fract,
  int,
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

// Clusters of tiny secondary sparks. Random timing gives a fine crackle.
function fuse(s) {
  return s.z.mul(1.04).add(0.65);
}
function splitAge(q, s) {
  return q.sub(fuse(s));
}

export default {
  variants: ["碎金雨", "裂菊", "绣球散星", "分层星尘"],
  stars: 1740,
  drag: 1.31,
  gravity: 1.16,
  life: 2.62,
  trail: 0.74,
  shape({
    star,
    noiseKey,
    s,
    delay,
    dir,
    speed,
    variant,
    strand,
    fadeStart,
    id,
    life,
    tip,
  }) {
    const group = floor(star.div(12));
    const z = group.add(0.5).div(72.5).sub(1);
    const theta = group.mul(2.399963).add(noiseKey);
    s.x.assign(fract(group.mul(0.754878).add(noiseKey.mul(0.0137))));
    s.z.assign(fract(sin(theta).mul(143.17)));
    delay.assign(s.x.mul(0.026));
    dir.assign(
      vec3(sqrt(z.mul(z).oneMinus()).mul(vec2(cos(theta), sin(theta))), z),
    );
    speed.assign(s.x.mul(0.21).add(0.79));
    If(variant.equal(int(1)), () => {
      dir.y.mulAssign(0.73);
      strand.mulAssign(1.5);
    });
    If(variant.equal(int(2)), () => {
      speed.mulAssign(sqrt(s.z).mul(0.53).add(0.48));
    });
    If(variant.equal(int(3)), () => {
      speed.mulAssign(mix(0.5, 1, step(0, cos(group))));
    });
    // Leave the attack of a late snap intact without lengthening its decay.
    fadeStart.assign(
      max(fadeStart, fuse(s).add(id.mul(0.19)).add(0.031).div(life)),
    );
    tip.mulAssign(0.76);
  },
  motion({ q, s, id, star, noiseKey, variant, dir, coast, pos, radius }) {
    const crackAge = splitAge(q, s).toVar();
    If(crackAge.greaterThan(0), () => {
      const grainDir = vec3(
        id,
        s.y,
        fract(star.mul(0.754878).add(noiseKey.mul(0.263))),
      )
        .sub(0.5)
        .toVar();
      const spray = grainDir.mul(0.18).toVar();
      If(variant.equal(int(1)), () => {
        spray.assign(dir.mul(grainDir.z).mul(0.32).add(grainDir.mul(0.052)));
      });
      If(variant.equal(int(2)), () => {
        spray.assign(grainDir.mul(s.y.mul(0.13).add(0.12)));
      });
      If(variant.equal(int(3)), () => {
        spray.y.subAssign(id.mul(0.12).add(0.066));
      });
      crackAge.addAssign(coast.mul(smoothstep(0, 0.045, crackAge)));
      pos.addAssign(spray.mul(radius).mul(exp(crackAge.mul(-4.8)).oneMinus()));
    });
  },
  burn({ q, s, star, id, power, tint, secondary }) {
    const sparkAge = splitAge(q, s);
    const carrier = step(0.5, float(uint(star).mod(uint(12))))
      .oneMinus()
      .toVar();
    // Brief individual snaps, timed from emission so old dust cannot relight.
    const snapC = sparkAge.sub(id.mul(0.19));
    const flash = exp(max(0, snapC.sub(0.025)).negate().mul(8.7))
      .mul(2.31)
      .add(0.081);
    power.mulAssign(
      carrier
        .mul(smoothstep(-0.076, 0, sparkAge).oneMinus())
        .add(flash.mul(smoothstep(0, 0.031, snapC))),
    );
    // The carrier dies before the new sparks flash in their own colour.
    tint.assign(mix(tint, secondary, smoothstep(-0.12, 0, snapC)));
  },
};
