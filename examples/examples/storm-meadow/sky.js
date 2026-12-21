import {
  Continue,
  Fn,
  If,
  Loop,
  atan,
  exp,
  float,
  hash,
  mix,
  normalize,
  positionWorldDirection,
  screenCoordinate,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { sea } from "./sea.js";

const bell = (x, width) => exp(x.div(width).pow(2).negate());

/** Low storm clouds with a break in the rain above the silver sea. */
export function createSky(preset, air, maps) {
  const time = uniform(0),
    gale = uniform(1);
  const [sx, , sz] = preset.sun;
  const sunward = vec2(sx, sz).normalize();
  const { direction: wind, field: tap } = air;
  const billow = (p, level = 0) => texture(maps.clouds, p).level(level);

  // Use the same moving cloud layer for the sky and its rough reflection.
  function layer(ray, level) {
    const sample = (p) => billow(p, level).sub(0.5);
    const drift = wind.mul(time.mul(0.0017).add(0.167));
    const deck = ray.xz.div(ray.y.max(0).add(0.27)).mul(0.213).toVar();
    const mass = sample(deck.mul(0.64).sub(drift)).toVar();
    const curl = sample(deck.mul(1.36).sub(drift).add(mass.rg.mul(0.18))).ba;
    const fold = deck.add(curl.mul(0.07)).sub(drift).toVar();
    const body = sample(fold.mul(1.56)).toVar();
    return { drift, deck, mass, fold, body };
  }

  function skylight(ray) {
    const { mass, body } = layer(ray, 3.8);
    const shade = smoothstep(-0.18, 0.25, body.b.add(mass.a.mul(0.75)));
    const cloud = mix(
      vec3(0.271, 0.313, 0.34),
      vec3(0.084, 0.127, 0.165),
      shade,
    );
    const cover = smoothstep(-0.07, 0.51, ray.y.add(body.b.mul(0.27)));
    return mix(vec3(0.355, 0.416, 0.465), cloud, cover);
  }

  function storm(ray, turned, mist) {
    const height = ray.y;
    const { drift, deck, mass, fold, body } = layer(ray, 0);
    const ridge = fold.mul(4.6).add(body.rg.mul(0.15)).toVar();
    const wisp = billow(ridge).sub(0.5).toVar();
    const fine = billow(fold.mul(13.4).add(wisp.rg.mul(0.16)))
      .r.sub(0.5)
      .toVar();
    const grain = wisp.g.mul(0.65).add(fine.mul(0.4)).toVar();

    const opening = height
      .sub(0.103)
      .add(body.b.mul(0.058))
      .add(wisp.g.mul(0.022))
      .toVar();
    const gap = bell(turned, 0.128).mul(bell(opening, 0.036)).toVar();
    const glow = bell(turned, 0.39).mul(bell(opening, 0.127)).toVar();
    const horizon = bell(turned, 0.55);
    const background = mix(
      vec3(0.235, 0.299, 0.347),
      vec3(0.965, 0.922, 0.852),
      horizon.mul(0.73).add(glow.mul(0.27)),
    );

    // Integrate the cloud from the far, lit edge to the shaded underside.
    const sky = background.toVar();
    const base = height
      .sub(0.049)
      .mul(2.69)
      .min(0.48)
      .add(mass.a.mul(0.22))
      .add(body.b.mul(0.36))
      .add(grain.mul(0.36))
      .sub(gap.mul(0.26))
      .toVar();
    Loop(7, ({ i }) => {
      const z = float(i).div(6).toVar();
      const uv = fold
        .mul(1.56)
        .add(deck.mul(z.sub(0.53).mul(-0.19)))
        .add(wisp.ba.mul(0.042))
        .toVar();
      const sample = billow(uv).sub(0.5).toVar();
      const detail = billow(uv.mul(3.65).add(sample.ba.mul(0.127))).g.sub(0.5);
      const shape = sample.b.mul(0.56).add(detail.mul(0.49)).toVar();
      const alpha = smoothstep(
        -0.19,
        0.23,
        base.add(shape).sub(z.mul(0.27)),
      ).mul(0.56);
      If(alpha.equal(0), () => {
        Continue();
      });

      const shadow = billow(uv.add(sunward.mul(0.027))).b.sub(0.5);
      const lit = smoothstep(
        -0.22,
        0.25,
        shape.mul(0.65).add(shadow.mul(0.85)).add(grain.mul(0.59)),
      )
        .oneMinus()
        .toVar();
      const dark = mix(
        vec3(0.097, 0.135, 0.171),
        vec3(0.219, 0.264, 0.296),
        lit,
      );
      const silver = glow
        .mul(lit.mul(0.45).add(0.55))
        .mul(z.mul(-0.72).add(0.838));
      const cloud = dark
        .add(vec3(0.81, 0.675, 0.52).mul(silver))
        .add(sample.b.sub(shadow).mul(0.099));
      sky.assign(mix(sky, cloud, alpha));
    });

    const relief = billow(ridge.add(sunward.mul(0.015))).g.sub(0.5);
    sky.addAssign(relief.sub(wisp.g).mul(glow.mul(0.145).add(0.076)));
    sky.assign(
      mix(background, sky, smoothstep(-0.012, 0.111, height).mul(0.98)),
    );

    // Thin low cloud crosses the opening faster than the main deck.
    const scud = billow(
      deck.mul(2.42).sub(drift.mul(3.7)).add(wisp.ba.mul(0.079)),
    );
    const curtain = smoothstep(0.38, 0.72, scud.r.add(grain.mul(0.27))).mul(
      bell(height.sub(0.068).add(scud.b.sub(0.5).mul(0.075)), 0.032),
    );
    sky.assign(
      mix(sky, vec3(0.135, 0.18, 0.216).add(glow.mul(0.31)), curtain.mul(0.39)),
    );

    // Slanting shafts below the opening and a darker sky upwind.
    const slope = turned.div(height.negate().add(0.173).max(0.031));
    const shafts = tap(vec2(slope.mul(0.245), time.mul(0.002))).r;
    const beam = smoothstep(0.028, 0.127, height)
      .oneMinus()
      .mul(bell(turned, 0.61))
      .mul(shafts.mul(0.093).add(0.018));
    sky.addAssign(vec3(1, 0.94, 0.85).mul(beam));
    const bank = bell(turned.add(0.96), 0.32).mul(
      smoothstep(0, 0.19, height).oneMinus(),
    );
    sky.assign(mix(sky, vec3(0.064, 0.104, 0.16), bank.mul(0.39)));
    return mix(sky, mist, exp(height.mul(-28)));
  }

  const background = Fn(() => {
    const ray = normalize(positionWorldDirection).toVar();
    const turned = atan(
      ray.xz.dot(vec2(sunward.y.negate(), sunward.x)),
      ray.xz.dot(sunward),
    ).toVar();

    // Look through the same drifting banks above and below the sea horizon.
    const span = ray.y.mul(-2.1).add(0.81);
    const path = ray.xz.mul(span).sub(wind.mul(time.mul(0.0035)));
    const bank = billow(path).toVar();
    const scud = billow(path.mul(2.2).add(bank.rg.mul(0.15)));
    const veil = bank.g.mul(0.66).add(scud.b.mul(0.34));
    const mist = mix(
      mix(vec3(0.202, 0.259, 0.302), vec3(0.363, 0.421, 0.464), veil),
      vec3(0.925, 0.885, 0.8),
      bell(turned, 0.43),
    ).toVar();

    const color = sea(ray, mist, {
      waterLevel: preset.sea,
      air,
      gale,
      sunward,
      time,
      maps,
      skylight,
    });
    If(ray.y.greaterThanEqual(0), () => {
      color.assign(storm(ray, turned, mist));
    });
    const film = hash(
      screenCoordinate.x.add(screenCoordinate.y.mul(16384)),
    ).sub(0.5);
    return vec4(color.add(film.mul(0.025)), 1);
  })();
  return { background, time, gale };
}
