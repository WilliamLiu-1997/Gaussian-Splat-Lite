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
  sin,
  smoothstep,
  sqrt,
  step,
  uint,
  vec2,
  vec3,
} from "three/tsl";

// Bunpo: paired jets from neighbouring charges cross the empty space between them.
function jetAge(q, s) {
  return q.sub(s.z.mul(0.36).add(0.35));
}
export default {
  variants: ["交错分砲", "雪绫双剪", "向心穿梭", "斜风织梭"],
  stars: 216,
  drag: 1.93,
  gravity: 1.22,
  life: 2.65,
  trail: 0.92,
  shape({ star, noiseKey, s, dir, variant, speed, delay, paint, honey }) {
    const pack = floor(star.div(18));
    const turn = pack.mul(2.399963).add(noiseKey);
    const z = pack.add(0.5).div(6).sub(1);
    s.x.assign(fract(pack.mul(0.754878).add(noiseKey.mul(0.013))));
    s.z.assign(fract(pack.mul(0.56984).add(noiseKey.mul(0.081))));
    dir.assign(
      vec3(sqrt(z.mul(z).oneMinus()).mul(vec2(cos(turn), sin(turn))), z),
    );
    If(variant.equal(int(1)), () => {
      dir.assign(vec3(cos(turn), z.mul(0.39), sin(turn)));
    });
    If(variant.equal(int(3)), () => {
      dir.assign(vec3(z.mul(1.32), cos(turn).mul(0.72), sin(turn).mul(0.63)));
    });
    speed.assign(s.x.mul(0.22).add(0.41));
    delay.assign(s.x.mul(0.015));
    paint.assign(honey);
  },
  motion({
    q,
    s,
    star,
    dir,
    id,
    variant,
    pos,
    radius,
    coast,
    paint,
    primary,
    secondary,
    ash,
    heart,
  }) {
    const travel = jetAge(q, s);
    If(travel.greaterThan(0), () => {
      const side = float(uint(star).mod(uint(2)))
        .mul(2)
        .sub(1)
        .toVar();
      const axis = normalize(vec3(dir.y.negate(), dir.x, 0)).toVar();
      const aim = axis
        .mul(side)
        .mul(0.73)
        .add(cross(dir, axis).mul(float(0.38).sub(id.mul(0.76))))
        .toVar();
      If(variant.equal(int(1)), () => {
        aim.assign(vec3(dir.x.mul(-1.06), side.mul(0.67), dir.z.mul(-1.06)));
      });
      If(variant.equal(int(2)), () => {
        aim.assign(
          dir.mul(-1.27).add(axis.mul(side).mul(s.x.mul(0.19).add(0.12))),
        );
      });
      If(variant.equal(int(3)), () => {
        aim.assign(
          vec3(
            dir.x.mul(-1.16),
            side.mul(s.x.mul(0.26).add(0.32)),
            side.mul(0.43),
          ),
        );
      });
      aim.addAssign(
        vec3(id, s.y, fract(star.mul(0.754)))
          .sub(0.5)
          .mul(0.23),
      );
      const jet = exp(travel.mul(-2.08));
      pos.addAssign(
        aim
          .mul(radius)
          .mul(s.y.mul(0.31).add(0.79))
          .mul(
            jet.oneMinus().add(
              jet
                .mul(2.08)
                .mul(coast)
                .mul(smoothstep(0, 0.037, travel)),
            ),
          ),
      );
      paint.assign(mix(primary, secondary, step(0, side)));
      ash.assign(mix(paint, heart, 0.27));
    });
  },
  burn({ power, q, s }) {
    power.mulAssign(mix(0.027, 1.09, smoothstep(0, 0.079, jetAge(q, s))));
  },
};
