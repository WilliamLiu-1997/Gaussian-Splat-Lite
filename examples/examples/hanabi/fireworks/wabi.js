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
  min,
  mix,
  normalize,
  sin,
  smoothstep,
  sqrt,
  uint,
  vec2,
  vec3,
} from "three/tsl";

// Low, warm charcoal fire with staggered forks, inspired by Edo wabi.
function forkAge(q, s) {
  return q.sub(s.z.mul(0.76).add(0.81));
}
export default {
  variants: ["和火松针", "老松枝垂", "茶火乱枝", "散穗余炭"],
  stars: 512,
  drag: 1.28,
  gravity: 1.46,
  life: 3.62,
  trail: 1.68,
  shape({
    star,
    noiseKey,
    dir,
    s,
    delay,
    speed,
    variant,
    gravity,
    strand,
    paint,
    ash,
    life,
    model,
    glitter,
    tip,
  }) {
    const twig = floor(star.div(8));
    const a = twig.mul(2.399963).add(noiseKey);
    const z = twig.add(0.5).div(32).sub(1);
    dir.assign(vec3(sqrt(z.mul(z).oneMinus()).mul(vec2(cos(a), sin(a))), z));
    s.x.assign(fract(twig.mul(0.754878).add(noiseKey.mul(0.017))));
    s.z.assign(fract(twig.mul(0.56984).add(noiseKey.mul(0.081))));
    delay.assign(s.x.mul(0.024));
    speed.assign(s.x.mul(0.22).add(0.66));
    If(variant.equal(int(1)), () => {
      dir.y.assign(dir.y.mul(0.64).add(0.43));
      gravity.mulAssign(1.39);
    });
    If(variant.equal(int(2)), () => {
      speed.mulAssign(s.z.mul(0.66).add(0.37));
      strand.mulAssign(0.62);
    });
    If(variant.equal(int(3)), () => {
      dir.assign(vec3(cos(a), z.mul(0.32).add(0.12), sin(a)));
    });
    paint.assign(vec3(1, s.z.mul(0.13).add(0.26), 0.038));
    ash.assign(vec3(0.78, 0.122, 0.012));
    life.assign(model.w.mul(s.y.mul(0.13).add(0.89)));
    glitter.assign(1.73);
    tip.assign(0.81);
  },
  motion({ q, s, star, dir, variant, id, pos, radius, coast }) {
    const fork = forkAge(q, s);
    If(fork.greaterThan(0), () => {
      const forkSide = float(uint(star).mod(uint(2)))
        .mul(2)
        .sub(1)
        .toVar();
      const axis = normalize(vec3(dir.z.negate(), 0, dir.x)).toVar();
      const split = dir.mul(0.17).add(axis.mul(forkSide).mul(0.077)).toVar();
      If(variant.equal(int(1)), () => {
        split.assign(
          vec3(0, -0.18, 0).add(axis.mul(id).mul(forkSide).mul(0.23)),
        );
      });
      If(variant.equal(int(2)), () => {
        split.assign(cross(dir, axis).mul(forkSide).mul(0.28));
      });
      If(variant.equal(int(3)), () => {
        split.assign(
          axis
            .mul(forkSide)
            .mul(0.29)
            .add(vec3(0, s.y.mul(0.41), 0)),
        );
      });
      const jet = exp(fork.mul(-2.4));
      pos.addAssign(
        split.mul(radius).mul(
          jet.oneMinus().add(
            jet
              .mul(2.4)
              .mul(coast)
              .mul(smoothstep(0, 0.043, fork)),
          ),
        ),
      );
      const endAge = max(0, fork.sub(0.43).sub(s.x.mul(0.27)));
      const ember = vec3(s.y, id, fract(star.mul(0.618))).sub(0.5);
      const lastJet = exp(endAge.mul(-3.3));
      pos.addAssign(
        ember
          .mul(radius)
          .mul(0.23)
          .mul(
            lastJet.oneMinus().add(
              lastJet
                .mul(3.3)
                .mul(coast)
                .mul(smoothstep(0, 0.032, endAge)),
            ),
          ),
      );
    });
  },
  burn({ power, q, s, phase }) {
    power.mulAssign(
      mix(0.176, 0.88, smoothstep(0, 0.21, forkAge(q, s))).mul(
        min(phase, 1).mul(0.69).oneMinus(),
      ),
    );
  },
};
