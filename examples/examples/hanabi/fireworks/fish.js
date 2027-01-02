import {
  If,
  cos,
  cross,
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
  sqrt,
  step,
  uint,
  vec2,
  vec3,
} from "three/tsl";

// Three silver fish share one carrier. Short, opposing thrusts leave
// unequal S-shaped wakes, then the stars coast and sink under gravity.
function swimAge(q, s) {
  return q.sub(s.z.mul(0.52).add(0.39));
}

export default {
  variants: ["银鱼分流", "潮间鱼群", "跃水银鳞", "流星潜鱼"],
  stars: 216,
  drag: 1.64,
  gravity: 1.39,
  life: 3.12,
  trail: 0.74,
  shape({
    star,
    noiseKey,
    s,
    delay,
    dir,
    speed,
    variant,
    gravity,
    strand,
    tip,
    scatter,
    paint,
    primary,
    ash,
    copper,
  }) {
    const pod = floor(star.div(3));
    const az = pod.mul(2.399963).add(noiseKey);
    const z = pod.add(0.5).div(36).sub(1);
    s.x.assign(fract(pod.mul(0.754878).add(noiseKey.mul(0.0137))));
    s.z.assign(fract(sin(az).mul(143.17)));
    delay.assign(s.x.mul(0.026));
    dir.assign(vec3(sqrt(z.mul(z).oneMinus()).mul(vec2(cos(az), sin(az))), z));
    speed.assign(s.x.mul(0.24).add(0.49));
    If(variant.equal(int(1)), () => {
      dir.assign(
        vec3(cos(az), z.mul(0.32).add(cos(az).mul(0.21)), sin(az).mul(0.79)),
      );
      delay.addAssign(dir.x.add(1).mul(0.19));
    });
    If(variant.equal(int(2)), () => {
      dir.assign(
        vec3(cos(az).mul(0.85), z.mul(0.51).add(0.53), sin(az).mul(0.78)),
      );
      gravity.mulAssign(1.45);
    });
    If(variant.equal(int(3)), () => {
      dir.y.assign(dir.y.mul(0.53).add(0.26));
      delay.addAssign(s.x.mul(0.42));
      strand.mulAssign(1.34);
    });
    tip.mulAssign(1.21);
    scatter.mulAssign(0.53);
    paint.assign(primary);
    ash.assign(mix(primary, copper, 0.48));
  },
  motion({
    q,
    s,
    star,
    dir,
    id,
    coast,
    variant,
    pos,
    radius,
    paint,
    secondary,
    ash,
    primary,
  }) {
    const swim = swimAge(q, s).toVar();
    If(swim.greaterThan(0), () => {
      const ray = float(uint(star).mod(uint(3)))
        .sub(1)
        .toVar();
      const axis = normalize(dir);
      const across = normalize(cross(axis, vec3(0, 1, 0))).toVar();
      const bank = s.x
        .mul(6.283185)
        .add(ray.mul(2.094395))
        .add(id.sub(0.5).mul(0.43));
      const fin = across.mul(cos(bank)).add(cross(axis, across).mul(sin(bank)));
      swim.addAssign(coast.mul(smoothstep(0, 0.05, swim)));
      const glide = exp(swim.mul(-1.68)).oneMinus();
      const dart = exp(swim.mul(-4.5)).oneMinus();
      const turn = exp(
        max(0, swim.sub(0.18).sub(id.mul(0.22))).mul(-3.9),
      ).oneMinus();
      const returnKick = exp(
        max(0, swim.sub(0.65).sub(s.y.mul(0.36))).mul(-3.2),
      ).oneMinus();
      const bend = id
        .mul(0.11)
        .add(0.19)
        .mul(dart)
        .sub(turn.mul(0.31).mul(turn))
        .add(returnKick.mul(0.19).mul(returnKick));
      const drift = axis.mul(s.y.mul(0.14).add(0.24)).toVar();
      If(variant.equal(int(1)), () => {
        drift.y.addAssign(ray.mul(0.13));
      });
      If(variant.equal(int(2)), () => {
        drift.y.subAssign(glide.mul(0.45));
      });
      If(variant.equal(int(3)), () => {
        drift.y.assign(float(-0.35).sub(id.mul(0.23)));
        drift.x.mulAssign(0.58);
      });
      pos.addAssign(
        radius.mul(
          drift
            .mul(glide)
            .add(fin.mul(bend))
            .add(cross(axis, fin).mul(0.09).mul(turn)),
        ),
      );
      paint.assign(mix(vec3(0.83, 0.94, 1), secondary, id.mul(0.36)));
      ash.assign(mix(paint, primary, 0.35));
    });
  },
  burn({ star, power, q, s, tint, heart, hot, phase }) {
    const carrier = step(0.5, float(uint(star).mod(uint(3)))).oneMinus();
    power.mulAssign(
      mix(carrier.mul(0.37), 1.15, smoothstep(0, 0.075, swimAge(q, s))),
    );
    tint.assign(
      mix(tint, heart, hot.mul(0.62).mul(smoothstep(0.63, 0.83, phase))),
    );
  },
};
