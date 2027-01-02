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
  uint,
  vec2,
  vec3,
} from "three/tsl";

// Hana-banrai: dark carriers, then one volley of white, short-lived flowers.
function fuse(s) {
  return s.z.mul(0.065).add(0.655);
}
function bloomAge(q, s) {
  return q.sub(fuse(s));
}
export default {
  variants: ["白花万雷", "三叠雷云", "斜挂银雷", "众星拱雷"],
  stars: 660,
  drag: 1.87,
  gravity: 1.16,
  life: 2.31,
  trail: 0.52,
  firelight({ variant }, t) {
    // A darker carrier, then a short scattered flash. Oblique salutes
    // take longer to traverse the sky than the other three patterns.
    const lead = variant === 2 ? 0.17 : 0;
    const peak = 1 - Math.min(1, Math.abs(t - 0.715 - lead) / (0.095 + lead));
    const bloom = Math.min(1, Math.max(0, (t - 0.655) / (0.07 + 2 * lead)));
    return { gain: 0.08 + 0.92 * bloom + 1.9 * peak, ink: [1, 0.96, 0.9] };
  },
  shape({
    breakGain,
    splitFlash,
    lane,
    star,
    noiseKey,
    s,
    dir,
    speed,
    delay,
    variant,
    life,
    id,
    fadeStart,
    paint,
    primary,
    ash,
    secondary,
    tip,
  }) {
    breakGain.assign(0.22);
    splitFlash.assign(
      lane
        .equal(2)
        .or(lane.equal(3))
        .and(uint(star).mod(uint(30)).equal(uint(0))),
    );
    const pack = floor(star.div(30));
    const a = pack.mul(2.399963).add(noiseKey);
    const z = pack.add(0.5).div(11).sub(1);
    s.x.assign(fract(pack.mul(0.754878).add(noiseKey.mul(0.013))));
    s.z.assign(fract(pack.mul(0.56984).add(noiseKey.mul(0.081))));
    dir.assign(vec3(sqrt(z.mul(z).oneMinus()).mul(vec2(cos(a), sin(a))), z));
    speed.assign(s.x.mul(0.12).add(0.76));
    delay.assign(0);
    If(variant.equal(int(1)), () => {
      const axis = float(uint(pack).mod(uint(3)))
        .mul(2.094395)
        .add(0.43);
      dir.assign(
        dir
          .mul(0.39)
          .add(vec3(cos(axis), sin(axis), cos(axis).mul(0.57)).mul(0.68)),
      );
    });
    If(variant.equal(int(2)), () => {
      dir.assign(
        vec3(
          z.mul(1.16),
          z.mul(0.55).add(sin(a).mul(0.33)),
          z.mul(0.52).add(cos(a).mul(0.39)),
        ),
      );
      delay.addAssign(z.add(1).mul(0.17));
    });
    If(variant.equal(int(3)), () => {
      speed.assign(0.95);
      If(pack.lessThan(5), () => {
        speed.assign(0.063);
      });
    });
    // The carrier's flight ends where the silver stars ignite.
    life.assign(fuse(s).add(1.5).add(id.sub(0.5).mul(0.18)));
    fadeStart.assign(0.81);
    paint.assign(mix(vec3(1, 0.94, 0.86), primary, 0.13));
    ash.assign(mix(vec3(0.78, 0.85, 1), secondary, 0.19));
    tip.mulAssign(0.81);
  },
  motion({
    q,
    s,
    id,
    variant,
    star,
    angle,
    extraVelocity,
    radius,
    pos,
    coast,
  }) {
    const burst = bloomAge(q, s);
    If(burst.greaterThan(0), () => {
      const reach = s.y
        .mul(0.086)
        .add(0.102)
        .add(s.z.mul(0.032))
        .add(id.mul(0.04))
        .toVar();
      If(variant.equal(int(3)).and(star.lessThan(150)), () => {
        reach.mulAssign(2.56);
      });
      const jet = exp(burst.mul(-4.35));
      const depth = float(uint(star).mod(uint(30)))
        .add(0.5)
        .div(15)
        .sub(1);
      const ray = vec3(
        sqrt(depth.mul(depth).oneMinus()).mul(
          vec2(cos(angle.add(id.mul(0.38))), sin(angle.add(id.mul(0.38)))),
        ),
        depth,
      );
      extraVelocity.assign(ray.mul(radius.mul(reach).mul(4.35).mul(jet)));
      pos.addAssign(
        ray
          .mul(radius)
          .mul(reach)
          .mul(jet.oneMinus())
          .add(extraVelocity.mul(coast).mul(smoothstep(0, 0.034, burst))),
      );
    });
  },
  burn({
    splitFlash,
    q,
    s,
    history,
    t,
    k,
    pos,
    base,
    dir,
    speed,
    radius,
    drag,
    g,
    size,
    lane,
    power,
    variant,
    star,
    tint,
  }) {
    // Reserve two grain slots per carrier for a tight flash and its glow.
    // Anchor both to the 3D split point, independent of the grain clock.
    If(splitFlash, () => {
      q.assign(fuse(s));
      history.assign(0);
      const ageB = t.sub(q);
      const fallB = exp(k.negate().mul(q)).oneMinus().div(k);
      pos.assign(
        base.add(
          dir.mul(speed.mul(radius).mul(exp(drag.negate().mul(q)).oneMinus())),
        ),
      );
      pos.y.subAssign(g.mul(q.sub(fallB)).div(k));
      pos.addAssign(
        vec3(dir.y, 0, dir.x.negate())
          .mul(s.z.sub(0.5))
          .mul(0.48)
          .mul(q.sub(fallB)),
      );
      size.assign(radius.mul(mix(0.009, 0.028, lane.sub(2))));
      power.assign(
        mix(5.1, 0.38, lane.sub(2))
          .mul(smoothstep(0, 0.009, ageB))
          .mul(smoothstep(0.009, 0.096, ageB).oneMinus()),
      );
      If(variant.equal(int(3)).and(star.lessThan(150)), () => {
        power.mulAssign(0.42);
      });
      tint.assign(vec3(1, 0.91, 0.77));
    }).Else(() => {
      const lightAge = max(0, bloomAge(q, s));
      power.mulAssign(
        smoothstep(0, 0.041, lightAge).mul(
          exp(lightAge.mul(-3.25)).mul(1.64).add(0.36),
        ),
      );
    });
  },
};
