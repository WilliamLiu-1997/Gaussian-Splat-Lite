import {
  If,
  cos,
  float,
  floor,
  fract,
  int,
  mix,
  normalize,
  sin,
  smoothstep,
  uint,
  vec3,
} from "three/tsl";
// Irregular bundles of dense sparks following a few large bending arms.
export default {
  variants: ["金棕榈", "椰冠", "鱼尾棕", "旋叶"],
  stars: 204,
  drag: 1.02,
  gravity: 1.95,
  life: 3.17,
  trail: 2.24,
  shape({
    star,
    noiseKey,
    dir,
    s,
    speed,
    tip,
    scatter,
    ash,
    copper,
    primary,
    glitter,
    variant,
    gravity,
    strand,
  }) {
    const ribP = floor(star.div(12));
    const biasP = fract(sin(ribP.mul(54.71).add(noiseKey)).mul(359.8)).sub(0.5);
    const a = ribP.mul(2.4).add(noiseKey).add(biasP.mul(0.39));
    dir.assign(
      normalize(
        vec3(cos(a), sin(a.mul(4.72)).mul(1.03).add(0.31), sin(a)).add(
          s.sub(0.5).mul(0.063),
        ),
      ),
    );
    speed.assign(cos(a.mul(2.3)).mul(0.12).add(0.83).add(s.x.mul(0.13)));
    tip.mulAssign(1.09);
    scatter.mulAssign(1.05);
    ash.assign(mix(copper, primary, 0.18));
    glitter.assign(1.4);
    If(variant.equal(int(1)), () => {
      dir.assign(
        normalize(
          vec3(
            cos(a),
            sin(a.mul(3)).mul(0.31).add(0.39).add(biasP.mul(0.32)),
            sin(a),
          ).add(s.sub(0.5).mul(0.08)),
        ),
      );
      gravity.mulAssign(1.64);
      strand.mulAssign(1.36);
    });
    If(variant.equal(int(2)), () => {
      speed.mulAssign(0.89);
      strand.mulAssign(0.76);
    });
    If(variant.equal(int(3)), () => {
      dir.y.addAssign(0.17);
      speed.mulAssign(s.z.mul(0.27).add(0.71));
    });
  },
  motion({ variant, star, pos, dir, radius, q, s }) {
    If(variant.equal(int(2)), () => {
      const fork = float(uint(star).mod(uint(3))).sub(1);
      pos.addAssign(
        vec3(dir.y.negate(), dir.x, 0)
          .mul(radius)
          .mul(fork)
          .mul(0.17)
          .mul(smoothstep(0.74, 1.91, q)),
      );
    });
    If(variant.equal(int(3)), () => {
      pos.addAssign(
        vec3(dir.z.negate(), 0, dir.x)
          .mul(radius)
          .mul(s.x.mul(0.19).add(0.23))
          .mul(smoothstep(0.35, 2.1, q)),
      );
    });
  },
  burn({ tint, secondary, hot, phase }) {
    tint.assign(mix(tint, secondary, hot.mul(smoothstep(0.43, 0.75, phase))));
  },
};
