import {
  If,
  abs,
  cos,
  exp,
  float,
  int,
  max,
  mix,
  normalize,
  sign,
  sin,
  smoothstep,
  step,
  vec3,
} from "three/tsl";
// Each star takes one independent course after a quiet coast. The impulse
// rises from zero and fades out without a discontinuity in position or speed.
export default {
  variants: ["四散飞梭", "折返流光", "俯冲流矢", "双翼冲天"],
  stars: 166,
  drag: 1.94,
  gravity: 1.27,
  life: 2.63,
  trail: 0.56,
  shape({
    speed,
    s,
    variant,
    dir,
    delay,
    tip,
    scatter,
    paint,
    honey,
    primary,
    ash,
    copper,
  }) {
    speed.assign(s.y.mul(0.24).add(0.34));
    If(variant.equal(int(1)), () => {
      speed.assign(s.x.mul(0.21).add(0.71));
    });
    If(variant.equal(int(2)), () => {
      dir.y.assign(dir.y.mul(0.46).add(0.43));
      speed.assign(0.74);
    });
    If(variant.equal(int(3)), () => {
      dir.y.mulAssign(0.36);
      delay.addAssign(abs(dir.x).mul(0.21).add(s.x.mul(0.17)));
    });
    tip.assign(1.38);
    scatter.assign(0.44);
    paint.assign(mix(honey, primary, 0.56));
    ash.assign(copper);
  },
  motion({
    q,
    s,
    id,
    dir,
    variant,
    h,
    radius,
    pos,
    coast,
    radialSpeed,
    paint,
    secondary,
    heart,
    ash,
    copper,
  }) {
    const dart = max(0, q.sub(0.45).sub(s.z.mul(0.42)));
    const course = vec3(
      cos(id.mul(6.28)),
      sin(id.mul(6.28)),
      s.x.sub(0.5).mul(1.8),
    ).toVar();
    course.assign(normalize(course.add(dir.mul(0.47))).mul(0.91));
    If(variant.equal(int(1)), () => {
      course.assign(
        vec3(
          dir.x.negate().sub(dir.y.mul(0.63)),
          dir.x.mul(0.36).sub(dir.y.mul(0.76)),
          h.mul(0.57),
        ).mul(1.62),
      );
    });
    If(variant.equal(int(2)), () => {
      course.assign(
        vec3(
          course.x.mul(0.52),
          float(-1.05).sub(s.x.mul(0.55)),
          course.z.mul(0.53),
        ),
      );
    });
    If(variant.equal(int(3)), () => {
      course.assign(
        vec3(
          dir.x.mul(0.46).add(sign(dir.x).mul(0.19)),
          s.y.mul(0.73).add(0.49),
          h.mul(0.42),
        ),
      );
    });
    const jet = exp(dart.mul(-3.62));
    const reach = course.mul(radius).mul(s.y.mul(0.13).add(0.46)).toVar();
    const kick = reach.mul(jet.mul(7.24).mul(jet.oneMinus()));
    pos.addAssign(
      reach.mul(jet.oneMinus()).mul(jet.oneMinus()).add(kick.mul(coast)),
    );
    dir.assign(dir.mul(radialSpeed).add(kick));
    radialSpeed.assign(1);
    paint.assign(
      mix(
        paint,
        mix(secondary, heart, step(0.43, s.x)),
        smoothstep(0, 0.13, dart),
      ),
    );
    ash.assign(mix(copper, paint, 0.67));
  },
  burn({ power, q, s }) {
    power.mulAssign(
      smoothstep(0.43, 0.53, q.sub(s.z.mul(0.42)))
        .mul(1.09)
        .add(0.078),
    );
  },
};
