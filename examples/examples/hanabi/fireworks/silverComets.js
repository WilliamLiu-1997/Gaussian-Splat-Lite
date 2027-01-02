import {
  If,
  cos,
  cross,
  exp,
  float,
  floor,
  fract,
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

// Three differently coloured cores behind 96 silver comets. Each comet opens
// tangentially in flight, carrying its own velocity into a shower of sparks.
function split(q, s, dir) {
  return q.sub(s.z.mul(0.43).add(0.76).sub(dir.y.mul(0.19)));
}
export default {
  variants: ["三重芯锦先蓝银乱"],
  stars: 1200,
  drag: 1.37,
  gravity: 1.24,
  life: 3.07,
  trail: 0.91,
  shape({
    star,
    dir,
    angle,
    speed,
    id,
    s,
    strand,
    paint,
    honey,
    secondary,
    primary,
    ash,
    tip,
    filament,
    life,
    fadeStart,
    noiseKey,
    delay,
    copper,
    scatter,
  }) {
    If(star.lessThan(432), () => {
      const deep = star.add(0.5).div(216).oneMinus();
      dir.assign(
        vec3(
          vec2(cos(angle), sin(angle)).mul(sqrt(deep.mul(deep).oneMinus())),
          deep,
        ),
      );
      speed.assign(
        step(0.15, id)
          .mul(0.19)
          .add(0.19)
          .add(step(0.47, id).mul(0.19))
          .mul(s.x.mul(0.026).add(0.987)),
      );
      strand.mulAssign(0.39);
      paint.assign(
        mix(mix(honey, secondary, step(0.15, id)), primary, step(0.47, id)),
      );
      ash.assign(paint.mul(0.51));
      tip.mulAssign(1.38);
      filament.mulAssign(0.29);
      life.assign(s.z.mul(0.075).add(2.56));
      fadeStart.assign(0.86);
    }).Else(() => {
      const carrierS = floor(star.sub(432).div(8));
      const azS = carrierS.mul(2.399963).add(noiseKey);
      const highS = carrierS.add(0.5).div(48).sub(1);
      const rimS = sqrt(highS.mul(highS).oneMinus());
      dir.assign(vec3(cos(azS).mul(rimS), highS, sin(azS).mul(rimS)));
      s.x.assign(fract(carrierS.mul(0.7548777).add(0.17)));
      s.z.assign(fract(carrierS.mul(0.5698403).add(noiseKey.mul(0.07))));
      speed.assign(s.x.mul(0.046).add(0.947));
      delay.assign(s.z.mul(0.019));
      paint.assign(honey);
      ash.assign(mix(copper, honey, 0.58));
      life.assign(s.y.mul(0.62).add(2.49));
      scatter.mulAssign(0.65);
    });
  },
  motion({
    star,
    q,
    s,
    dir,
    coast,
    pos,
    radius,
    id,
    paint,
    honey,
    heart,
    primary,
    ash,
    tip,
  }) {
    If(star.greaterThanEqual(432), () => {
      const ageS = max(0, split(q, s, dir));
      const tangentS = normalize(vec3(dir.z.negate(), 0, dir.x)).toVar();
      const bitangentS = cross(dir, tangentS);
      const turnS = float(uint(star).mod(uint(8)))
        .mul(0.785398)
        .add(s.x.mul(6.283185))
        .add(s.y.sub(0.5).mul(0.45))
        .toVar();
      const brakeS = exp(ageS.mul(-2.25));
      const throwS = brakeS.oneMinus().add(
        brakeS
          .mul(2.25)
          .mul(coast)
          .mul(smoothstep(0, 0.045, ageS)),
      );
      const sprayS = tangentS.mul(cos(turnS)).add(bitangentS.mul(sin(turnS)));
      pos.addAssign(
        radius
          .mul(throwS)
          .mul(
            sprayS
              .mul(s.y.mul(0.079).add(0.048))
              .add(dir.mul(id.mul(0.12).add(0.06))),
          ),
      );
      paint.assign(
        mix(
          honey,
          mix(heart, primary, step(0.51, id)),
          smoothstep(0, 0.16, ageS),
        ),
      );
      ash.assign(mix(ash, paint, smoothstep(0.073, 0.21, ageS)));
      tip.mulAssign(float(1.34).sub(smoothstep(0, 0.21, ageS).mul(0.39)));
    });
  },
  burn({ star, q, s, dir, power }) {
    If(star.greaterThanEqual(432), () => {
      const openedS = smoothstep(0, 0.13, split(q, s, dir));
      const firstS = step(0.5, float(uint(star).mod(uint(8)))).oneMinus();
      power.mulAssign(mix(firstS.mul(1.64), 0.89, openedS));
    }).Else(() => {
      power.mulAssign(smoothstep(0.32, 0.76, q).mul(1.33).add(0.11));
    });
  },
};
