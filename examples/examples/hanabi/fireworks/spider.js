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
  normalize,
  sin,
  smoothstep,
  sqrt,
  uint,
  vec2,
  vec3,
} from "three/tsl";
// Fast, fine-spoked breaks. The sparks within one ray have a small spread
// of launch velocities, giving each streak its own taper as it brakes.
export default {
  variants: ["银线蛛菊", "错落长针", "双层剑菊", "金丝散尾"],
  stars: 512,
  drag: 1.74,
  gravity: 1.29,
  life: 2.7,
  trail: 1.43,
  shape({
    star,
    noiseKey,
    dir,
    s,
    speed,
    delay,
    ash,
    primary,
    tip,
    scatter,
    filament,
    variant,
    paint,
    secondary,
    life,
    heart,
    honey,
    copper,
    glitter,
    strand,
  }) {
    const ray = floor(star.div(8));
    const a = ray.mul(2.399963).add(noiseKey);
    const depthS = ray.add(0.5).div(32).sub(1);
    const reach = fract(ray.mul(5.723).add(noiseKey.mul(0.0421)))
      .mul(0.205)
      .add(0.84);
    const ring = float(uint(ray).mod(uint(2)));
    dir.assign(
      normalize(
        vec3(
          sqrt(depthS.mul(depthS).oneMinus()).mul(vec2(cos(a), sin(a))),
          depthS,
        ).add(s.sub(0.5).mul(0.019)),
      ),
    );
    speed.assign(reach.mul(s.z.mul(0.057).add(0.97)));
    delay.assign(s.y.mul(0.017));
    ash.assign(mix(primary, vec3(1, 0.74, 0.42), 0.34));
    tip.mulAssign(0.71);
    scatter.mulAssign(0.34);
    filament.mulAssign(1.11);
    If(variant.equal(int(1)), () => {
      speed.mulAssign(ring.mul(0.55).add(0.62));
      paint.assign(mix(secondary, primary, ring));
      ash.assign(paint.mul(0.62));
      life.mulAssign(ring.mul(0.23).add(0.81));
    })
      .ElseIf(variant.equal(int(2)), () => {
        speed.mulAssign(ring.mul(0.54).add(0.51));
        delay.addAssign(ring.oneMinus().mul(0.46));
        paint.assign(mix(heart, primary, ring));
        ash.assign(paint.mul(0.76));
        dir.y.addAssign(ring.oneMinus().mul(0.07));
      })
      .ElseIf(variant.equal(int(3)), () => {
        paint.assign(honey);
        ash.assign(copper);
        glitter.mulAssign(2);
        strand.mulAssign(1.24);
      });
  },
  motion({ variant, q, id, pos, s, radius, coast }) {
    If(variant.equal(int(3)), () => {
      const splinter = max(q.sub(0.71).sub(id.mul(0.18)), 0);
      pos.addAssign(
        s
          .sub(0.5)
          .mul(radius)
          .mul(0.18)
          .mul(
            exp(
              splinter.add(coast.mul(smoothstep(0, 0.06, splinter))).mul(-2.1),
            ).oneMinus(),
          ),
      );
    });
  },
  burn({ tint, secondary, phase, hot, power }) {
    tint.assign(mix(tint, secondary, smoothstep(0.47, 0.74, phase).mul(hot)));
    power.mulAssign(smoothstep(0.28, 0.64, phase).mul(0.33).oneMinus());
  },
};
