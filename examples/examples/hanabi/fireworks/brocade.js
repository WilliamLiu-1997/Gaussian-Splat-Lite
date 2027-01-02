import {
  If,
  cos,
  exp,
  floor,
  int,
  mix,
  normalize,
  sin,
  smoothstep,
  sqrt,
  step,
  vec3,
} from "three/tsl";
import { colourChange } from "../engine/shaders/sparkle.js";

const cobalt = colourChange(0.37, 0.95, 0.34);

// Nishiki kamuro — glitter drifts off the dense long golden filaments.
export default {
  variants: ["锦冠", "锦帘", "金束", "锦簇"],
  stars: 394,
  drag: 0.96,
  gravity: 1.8,
  life: 4.08,
  trail: 2.88,
  firelight({ variant, inks: [main] }, t) {
    if (variant !== 0 || main[2] - main[0] <= 0.5) return;
    return cobalt.light([1, 0.54, 0.13], [0.009, 0.115, 1], t);
  },
  shape({
    speed,
    s,
    ash,
    copper,
    honey,
    paint,
    primary,
    scatter,
    drag,
    glitter,
    tip,
    id,
    secondary,
    strand,
    life,
    variant,
    h,
    dir,
    angle,
    gravity,
    star,
    noiseKey,
  }) {
    speed.mulAssign(s.z.mul(0.14).add(0.89));
    ash.assign(mix(copper, honey, s.y.mul(0.26)));
    paint.assign(mix(primary, honey, s.x.mul(0.53)));
    scatter.mulAssign(0.83);
    drag.mulAssign(s.z.mul(0.15).add(0.91));
    glitter.assign(1.85);
    tip.mulAssign(0.84);
    If(id.lessThan(0.175), () => {
      speed.mulAssign(0.53);
      paint.assign(secondary);
      ash.assign(secondary.mul(0.48));
      strand.assign(0.56);
      tip.mulAssign(1.3);
      life.mulAssign(0.66);
    });
    If(variant.equal(int(1)), () => {
      const plumeB = h.mul(0.83).add(0.03);
      const spreadB = sqrt(plumeB.mul(plumeB).oneMinus());
      dir.assign(
        vec3(
          spreadB.mul(sin(angle)),
          plumeB.mul(0.56).add(0.25),
          spreadB.mul(cos(angle)),
        ),
      );
      speed.mulAssign(s.y.mul(0.31).add(0.76));
      gravity.mulAssign(s.z.mul(0.39).add(1.23));
      strand.mulAssign(1.28);
    });
    If(variant.equal(int(2)).and(id.greaterThan(0.175)), () => {
      const rib = floor(star.div(20)).mul(2.39996).add(noiseKey);
      dir.assign(
        normalize(
          vec3(cos(rib), sin(rib), sin(rib.mul(5)).mul(0.91)).add(
            s.sub(0.5).mul(0.093),
          ),
        ),
      );
    });
  },
  motion({ variant, id, s, u, dt, pos, radius, q, coast, glitter }) {
    If(variant.equal(int(3)).and(id.greaterThan(0.175)), () => {
      const split = s
        .sub(0.5)
        .mul(0.18)
        .add(
          u
            .sub(0.5)
            .mul(0.09)
            .mul(smoothstep(0, 0.42, dt)),
        );
      pos.addAssign(
        split
          .mul(radius)
          .mul(smoothstep(1.04, 1.96, q.add(coast).sub(id.mul(0.26)))),
      );
      glitter.mulAssign(2.1);
    });
  },
  burn({
    id,
    tint,
    heart,
    phase,
    hot,
    variant,
    primary,
    q,
    s,
    secondary,
    honey,
    lane,
    size,
    power,
    ash,
    dt,
  }) {
    If(id.greaterThan(0.175), () => {
      tint.assign(
        mix(tint, heart, smoothstep(0.57, 0.79, phase).mul(hot).mul(0.83)),
      );
    });
    If(
      variant.equal(int(0)).and(primary.b.sub(primary.r).greaterThan(0.5)),
      () => {
        // A gold shell with cold tips. Individual pellets turn from gold
        // to cobalt, then only a few of them break into silver. Detached
        // gold grains cool independently of their parent's change of ink.
        const blueB = smoothstep(0.56, 0.76, q.add(s.x.sub(0.5).mul(0.17)));
        const fleckB = smoothstep(1.1, 1.41, q.add(s.z.mul(0.38))).mul(
          step(0.79, s.y),
        );
        const beadB = mix(vec3(0.009, 0.115, 1), heart, fleckB).toVar();
        If(id.lessThan(0.175), () => {
          beadB.assign(mix(secondary, heart, step(0.59, s.z)));
        });
        tint.assign(mix(honey, beadB, cobalt.shader(q, s)));
        If(lane.lessThan(1.5), () => {
          size.mulAssign(blueB.mul(0.32).add(1));
          power.mulAssign(blueB.mul(0.37).add(1));
        }).Else(() => {
          tint.assign(mix(ash, tint, exp(dt.negate().mul(6.4))));
          power.mulAssign(blueB.mul(0.79).oneMinus());
        });
      },
    );
  },
};
