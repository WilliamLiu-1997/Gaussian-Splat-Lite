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
  mix,
  normalize,
  sin,
  smoothstep,
  step,
  uint,
  vec3,
} from "three/tsl";

// Each crown rib breaks into a pendant and two fine lateral streamers.
// All three inherit one ballistic path until the fork opens.
function fork(q, s, dir) {
  return q.sub(s.z.mul(0.56).add(1.13).add(dir.y.mul(0.36)));
}

export default {
  variants: ["金冕垂珠", "双层银钿", "斜冠流苏", "三重星帘"],
  stars: 720,
  drag: 1.14,
  gravity: 3.08,
  life: 4.67,
  trail: 3.06,
  shape({
    star,
    s,
    noiseKey,
    delay,
    variant,
    gravity,
    dir,
    speed,
    life,
    model,
    fadeStart,
    paint,
    ash,
    copper,
    scatter,
    glitter,
    filament,
    tip,
  }) {
    const rib = floor(star.div(3));
    const tier = float(uint(rib).mod(uint(3))).toVar();
    s.x.assign(fract(rib.mul(0.754878).add(noiseKey.mul(0.0137))));
    s.z.assign(fract(rib.mul(0.56984).add(noiseKey.mul(0.031))));
    const az = rib.mul(2.399963).add(noiseKey);
    const rim = s.x.mul(0.149).add(0.93).toVar();
    const height = s.x.mul(0.52).mul(s.x).add(0.23).toVar();
    const silver = step(0.82, s.z).toVar();
    delay.assign(s.x.mul(0.036));
    If(variant.equal(int(1)), () => {
      const inset = step(0.5, tier).oneMinus();
      rim.assign(float(1.07).sub(inset.mul(0.47)));
      height.assign(
        inset
          .mul(0.49)
          .add(0.22)
          .add(cos(az.mul(2)).mul(0.15)),
      );
      gravity.mulAssign(float(1.07).sub(inset.mul(0.32)));
      delay.addAssign(inset.mul(0.19));
      silver.assign(inset.oneMinus());
    })
      .ElseIf(variant.equal(int(2)), () => {
        height.assign(cos(az).mul(0.45).add(0.34).add(s.x.mul(0.13)));
        rim.mulAssign(float(1.04).sub(cos(az).mul(0.27)));
        delay.addAssign(cos(az).oneMinus().mul(0.16));
        silver.assign(step(0, sin(az)));
      })
      .ElseIf(variant.equal(int(3)), () => {
        rim.assign(float(1.19).sub(tier.mul(0.39)));
        height.assign(tier.mul(0.33).add(0.062).add(s.x.sub(0.5).mul(0.16)));
        delay.addAssign(tier.mul(0.127));
        gravity.mulAssign(float(1.19).sub(tier.mul(0.12)));
        silver.assign(abs(tier.sub(1)).oneMinus());
      });
    dir.assign(
      vec3(
        rim.mul(cos(az)),
        height.add(s.z.sub(0.5).mul(0.24)),
        rim.mul(sin(az)),
      ),
    );
    speed.assign(s.x.mul(0.106).add(0.92));
    life.assign(model.w.mul(s.z.mul(0.15).add(0.84).add(s.y.mul(0.048))));
    fadeStart.assign(0.879);
    paint.assign(mix(vec3(1, 0.64, 0.17), vec3(0.81, 0.92, 1), silver));
    ash.assign(mix(copper, paint, silver.mul(0.4).add(0.45)));
    scatter.assign(0.43);
    glitter.assign(1.72);
    filament.assign(1.34);
    tip.assign(0.98);
  },
  motion({
    q,
    s,
    dir,
    star,
    coast,
    pos,
    radius,
    secondary,
    heart,
    paint,
    tip,
  }) {
    const branchAge = max(0, fork(q, s, dir));
    const tine = float(uint(star).mod(uint(3)))
      .sub(1)
      .toVar();
    const turn = exp(branchAge.mul(-1.43));
    const outflow = turn.oneMinus().add(
      turn
        .mul(1.43)
        .mul(coast)
        .mul(smoothstep(0, 0.06, branchAge)),
    );
    const tangent = normalize(vec3(dir.z.negate(), 0, dir.x)).toVar();
    const spray = tangent.mul(tine).mul(s.x.mul(0.082).add(0.086)).toVar();
    spray.y.assign(abs(tine).mul(0.034).sub(abs(tine).oneMinus().mul(0.148)));
    pos.addAssign(radius.mul(spray).mul(outflow));
    const jewel = mix(secondary, heart, abs(tine).oneMinus());
    paint.assign(mix(paint, jewel, smoothstep(0.13, 0.54, branchAge)));
    tip.mulAssign(smoothstep(0.21, 0.64, branchAge).mul(0.59).add(1));
  },
  burn({ q, s, dir, lane, power, phase }) {
    const spreadB = smoothstep(0, 0.19, fork(q, s, dir));
    If(lane.lessThan(1.5), () => {
      power.mulAssign(mix(0.38, 1.28, spreadB));
    }).Else(() => {
      power.mulAssign(
        mix(0.54, 0.94, spreadB).mul(
          smoothstep(0.67, 0.96, phase).mul(0.39).oneMinus(),
        ),
      );
    });
  },
};
