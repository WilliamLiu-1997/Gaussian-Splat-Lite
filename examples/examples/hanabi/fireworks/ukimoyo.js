import {
  If,
  cos,
  exp,
  float,
  floor,
  fract,
  int,
  mix,
  sin,
  smoothstep,
  sqrt,
  step,
  uint,
  vec2,
  vec3,
} from "three/tsl";

// A full chrysanthemum opens first. The concealed packets flower in its wake.
function budAge(q, s) {
  return q.sub(s.z.mul(0.43).add(1.43).add(s.x.mul(0.15)));
}
export default {
  variants: ["浮花锦心", "浮环彩冠", "弧上簪花", "落英浮绣"],
  stars: 972,
  drag: 1.43,
  gravity: 1.03,
  life: 3.42,
  trail: 0.96,
  shape({
    star,
    dir,
    angle,
    speed,
    s,
    life,
    ash,
    honey,
    primary,
    variant,
    gravity,
    strand,
    noiseKey,
    delay,
    model,
    filament,
    tip,
    paint,
    secondary,
    heart,
  }) {
    If(star.lessThan(396), () => {
      const z = star.add(0.5).div(198).sub(1);
      dir.assign(
        vec3(sqrt(z.mul(z).oneMinus()).mul(vec2(cos(angle), sin(angle))), z),
      );
      speed.assign(s.x.mul(0.085).add(0.95));
      life.assign(s.z.mul(0.27).add(1.52));
      ash.assign(mix(honey, primary, 0.43));
      If(variant.equal(int(3)), () => {
        dir.y.addAssign(0.17);
        gravity.mulAssign(1.5);
        strand.mulAssign(1.76);
      });
    }).Else(() => {
      const pod = floor(star.sub(396).div(48));
      const a = pod.mul(2.399963).add(noiseKey);
      const depth = pod.add(0.5).div(6).sub(1);
      s.x.assign(fract(pod.mul(0.754878).add(noiseKey.mul(0.013))));
      s.z.assign(fract(pod.mul(0.56984).add(noiseKey.mul(0.081))));
      dir.assign(
        vec3(
          sqrt(depth.mul(depth).oneMinus()).mul(vec2(cos(a), sin(a))),
          depth,
        ),
      );
      speed.assign(0.56);
      delay.assign(0);
      If(variant.equal(int(1)), () => {
        dir.assign(vec3(cos(a), sin(a), depth.mul(0.43).add(sin(a).mul(0.33))));
        speed.assign(s.z.mul(0.17).add(0.73));
      });
      If(variant.equal(int(2)), () => {
        dir.assign(
          vec3(
            depth,
            float(0.59).sub(depth.mul(depth)),
            depth.mul(0.47).add(cos(a).mul(0.38)),
          ),
        );
        speed.assign(0.91);
      });
      If(variant.equal(int(3)), () => {
        speed.assign(0.78);
        delay.addAssign(dir.y.oneMinus().mul(0.36));
      });
      dir.addAssign(vec3(s.x.sub(0.5), s.z.sub(0.5), s.x.sub(s.z)).mul(0.122));
      life.assign(model.w.mul(s.y.mul(0.15).add(0.83)));
      filament.mulAssign(0.35);
      strand.mulAssign(0.69);
      tip.mulAssign(1.16);
      paint.assign(mix(secondary, heart, step(0.49, s.x)));
      ash.assign(paint.mul(0.68));
    });
  },
  motion({ q, s, star, angle, variant, id, pos, radius, coast }) {
    const bud = budAge(q, s);
    If(star.greaterThanEqual(396).and(bud.greaterThan(0)), () => {
      const z = float(uint(star.sub(396)).mod(uint(48)))
        .add(0.5)
        .div(24)
        .sub(1)
        .toVar();
      const leaf = vec3(
        sqrt(z.mul(z).oneMinus()).mul(vec2(cos(angle), sin(angle))),
        z,
      ).toVar();
      If(variant.equal(int(1)), () => {
        leaf.mulAssign(s.x.mul(0.15).add(0.78));
      });
      If(variant.equal(int(2)), () => {
        leaf.mulAssign(id.mul(0.43).add(0.57));
        leaf.y.addAssign(0.23);
      });
      If(variant.equal(int(3)), () => {
        leaf.y.assign(leaf.y.mul(0.63).sub(0.71));
      });
      const jet = exp(bud.mul(-3.24));
      const spreadU = s.z.mul(0.071).add(0.142).add(s.y.mul(0.042));
      pos.addAssign(
        leaf
          .mul(radius)
          .mul(spreadU)
          .mul(
            jet.oneMinus().add(
              jet
                .mul(3.24)
                .mul(coast)
                .mul(smoothstep(0, 0.055, bud)),
            ),
          ),
      );
    });
  },
  burn({ star, q, s, power, tint, honey, id }) {
    If(star.greaterThanEqual(396), () => {
      const bloomU = budAge(q, s);
      power.mulAssign(
        smoothstep(0, 0.112, bloomU).mul(
          float(1.12).sub(smoothstep(0.62, 1.31, bloomU).mul(0.44)),
        ),
      );
      tint.assign(
        mix(tint, honey, smoothstep(0.48, 1.1, bloomU).mul(0.43).mul(id)),
      );
    });
  },
};
