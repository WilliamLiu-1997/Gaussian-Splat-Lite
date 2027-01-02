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
  sin,
  smoothstep,
  sqrt,
  step,
  uint,
  vec2,
  vec3,
} from "three/tsl";
import { incandescent, sparkle } from "../engine/shaders/sparkle.js";
// Small flowers split from moving parent stars with their inherited drift.
// All children of a single parent separate at exactly the same instant.
export default {
  variants: ["霞草", "流萤小菊", "金霞垂枝", "银霰花束"],
  stars: 1640,
  drag: 1.18,
  gravity: 1.27,
  life: 3.87,
  trail: 0.46,
  shape({
    star,
    noiseKey,
    s,
    delay,
    life,
    model,
    dir,
    speed,
    variant,
    gravity,
    paint,
    primary,
    heart,
    id,
    ash,
    secondary,
    tip,
    filament,
    strand,
  }) {
    const cluster = floor(star.div(41));
    const levelC = float(0.975).sub(cluster.mul(0.05));
    const azC = noiseKey.add(cluster.mul(2.399963));
    const outC = sqrt(levelC.mul(levelC).oneMinus());
    // All children match the carrier's launch, drag and gravitational drift.
    s.x.assign(fract(cluster.mul(0.754878).add(noiseKey.mul(0.031))));
    s.z.assign(fract(cluster.mul(0.56984).add(noiseKey.mul(0.057))));
    delay.assign(s.x.mul(0.033));
    life.assign(model.w.mul(s.y.mul(0.16).add(0.82)));
    dir.assign(vec3(outC.mul(cos(azC)), levelC, outC.mul(sin(azC))));
    speed.assign(cos(azC.mul(3)).mul(0.11).add(0.82));
    If(variant.equal(int(1)), () => {
      speed.assign(
        abs(cos(azC.mul(2)))
          .mul(0.43)
          .add(0.53),
      );
    });
    If(variant.equal(int(2)), () => {
      dir.y.assign(levelC.mul(0.57).add(0.35));
      gravity.mulAssign(1.97);
    });
    If(variant.equal(int(3)), () => {
      dir.assign(
        vec3(dir.x.mul(0.91), dir.y.mul(0.82).add(0.24), dir.z.mul(0.74)),
      );
      speed.mulAssign(0.91);
    });
    speed.mulAssign(s.x.mul(0.19).add(0.89));
    paint.assign(mix(primary, heart, step(0.64, id)));
    ash.assign(secondary);
    tip.mulAssign(1.07);
    filament.mulAssign(0.092);
    If(variant.equal(int(2)), () => {
      filament.assign(0.49);
      strand.mulAssign(2.13);
    });
  },
  burn(particle) {
    const {
      star,
      noiseKey,
      variant,
      dir,
      s,
      q,
      id,
      angle,
      pos,
      radius,
      coast,
      power,
      tint,
      honey,
    } = particle;
    const burstKey = floor(star.div(41)).mul(2.399963).add(noiseKey);
    const splitAge = sin(burstKey.mul(3))
      .mul(0.31)
      .add(0.98)
      .add(cos(burstKey).mul(0.083))
      .toVar();
    If(variant.equal(int(1)), () => {
      splitAge.addAssign(dir.y.oneMinus().mul(0.57));
    });
    If(variant.equal(int(2)), () => {
      splitAge.addAssign(0.47);
    });
    If(variant.equal(int(3)), () => {
      splitAge.assign(abs(dir.x).mul(0.73).add(0.87).add(s.z.mul(0.17)));
    });
    const bloomAge = max(0, q.sub(splitAge));
    const grainZ = id.mul(2).sub(1);
    const flowerDir = vec3(
      vec2(cos(angle), sin(angle)).mul(
        sqrt(max(0, grainZ.mul(grainZ).oneMinus())),
      ),
      grainZ,
    ).toVar();
    const jetC = exp(bloomAge.mul(-2.1));
    If(variant.equal(int(2)), () => {
      flowerDir.y.subAssign(s.y.mul(0.51).add(1.08).mul(bloomAge));
    });
    pos.addAssign(
      flowerDir
        .mul(radius)
        .mul(s.x.mul(0.084).add(0.112).add(s.y.mul(0.047)))
        .mul(
          jetC.oneMinus().add(
            jetC
              .mul(2.1)
              .mul(coast)
              .mul(smoothstep(0, 0.046, bloomAge)),
          ),
        ),
    );
    const glow = sparkle(
      particle,
      bloomAge.mul(s.y.mul(1.53).add(1.48)).add(id),
      0.51,
    );
    const started = smoothstep(0, 0.19, bloomAge);
    const leaderC = step(0.5, float(uint(star).mod(uint(41))))
      .oneMinus()
      .toVar();
    const parentLight = leaderC
      .mul(0.93)
      .mul(smoothstep(0.22, 0.91, q).oneMinus());
    power.mulAssign(mix(parentLight, glow.mul(1.85).add(0.061), started));
    tint.assign(mix(honey, tint, started));
    incandescent(particle, glow, started);
  },
};
