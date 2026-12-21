import { Fn, PI, mix, sin, sqrt, vec3 } from "three/tsl";

/** Bright white light with only a faint wash of the film's rainbow. */
export function pearl(film, tint) {
  return mix(vec3(1), film.mul(0.55).add(0.55), tint);
}

/**
 * Soap film colour: thin-film interference of a film that drains thinner towards the top,
 * with slow swirls carrying the bands around.
 */
export const thinFilm = Fn(([normal, facing, age]) => {
  const swirl = sin(
    normal
      .dot(vec3(2.1, 3.3, -1.7))
      .mul(2.4)
      .add(age.mul(0.6)),
  )
    .mul(0.6)
    .add(
      sin(
        normal
          .dot(vec3(-3.1, 1.2, 2.6))
          .mul(3.1)
          .sub(age.mul(0.8)),
      ).mul(0.4),
    );
  // Micrometres.
  const thickness = normal.y.mul(-0.17).add(0.43).add(swirl.mul(0.07));
  // Refraction inside the film (n = 1.33) shortens the path at grazing angles less than in air.
  const cosine = sqrt(facing.mul(facing).oneMinus().div(1.769).oneMinus());
  const path = thickness.mul(cosine).mul(2.66);
  const wave = sin(
    vec3(path)
      .div(vec3(0.65, 0.53, 0.45))
      .mul(PI),
  );
  return wave.mul(wave);
});
