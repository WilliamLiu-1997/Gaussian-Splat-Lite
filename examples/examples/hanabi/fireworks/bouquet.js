import {
  If,
  abs,
  cos,
  float,
  floor,
  fract,
  int,
  min,
  mix,
  round,
  sign,
  sin,
  smoothstep,
  sqrt,
  step,
  vec3,
} from "three/tsl";
import { sparkle } from "../engine/shaders/sparkle.js";
// Each of three quiet carriers opens into eighty short-lived stars.
// Hold the fuse and handoff constant within each group, including in depth.
export default {
  ground: true,
  stars: 240,
  drag: 1.61,
  gravity: 3.65,
  life: 1.49,
  trail: 0.79,
  variants: ["三枝花束", "垂穗流金", "双向分束", "碎星迎春"],
  shape({
    star,
    base,
    span,
    noiseKey,
    s,
    delay,
    paint,
    primary,
    secondary,
    variant,
    strand,
    glitter,
    honey,
    heart,
    life,
    flight,
    handoff,
    arrival,
    liftGain,
    dir,
    drag,
    id,
    gravity,
    speed,
    radius,
    ash,
    copper,
    filament,
    tip,
    scatter,
  }) {
    const pod = floor(star.div(80));
    const branch = pod.sub(1);
    const centre = abs(branch).oneMinus();
    const axis = round(base.x.div(span.mul(0.978)).add(2.5)).sub(2.5);
    const seed = fract(noiseKey.mul(0.0137).add(pod.mul(0.75488)));
    const width = min(1, span.div(25));
    const top = centre.mul(6).add(16).toVar();
    const lean = branch.mul(7.7).toVar();
    const az = star.mul(2.39996).add(noiseKey);
    const rim = sqrt(s.x);
    const petal = vec3(
      cos(az).mul(rim),
      float(1.55).sub(s.x.mul(0.86)),
      sin(az).mul(rim),
    )
      .mul(8.6)
      .toVar();
    delay.assign(abs(axis).sub(0.5).mul(0.18).add(centre.mul(0.31)));
    paint.assign(mix(primary, secondary, centre));
    If(variant.equal(int(1)), () => {
      // A descending fringe unfurls from a trio of higher, rising tips.
      top.assign(branch.mul(2.5).add(27));
      lean.assign(branch.mul(6.3));
      petal.assign(
        vec3(cos(az).mul(6.3), float(3.5).sub(s.x.mul(7.3)), sin(az).mul(5.8)),
      );
      delay.assign(axis.add(2.5).mul(0.14).add(pod.mul(0.175)));
      strand.mulAssign(1.48);
      glitter.assign(1.85);
      paint.assign(mix(primary, honey, 0.52));
    })
      .ElseIf(variant.equal(int(2)), () => {
        const fork = step(0.5, s.y).mul(2).sub(1);
        top.assign(centre.mul(4.6).add(19));
        lean.assign(branch.mul(7.9));
        petal.assign(
          vec3(
            fork.mul(s.z.mul(2.9).add(4.6)).add(cos(az).mul(1.8)),
            float(9.8).sub(s.z.mul(6.7)),
            sin(az).mul(3.8),
          ),
        );
        paint.assign(mix(primary, secondary, step(0, fork)));
        delay.assign(
          float(2.5).sub(abs(axis)).mul(0.23).add(centre.oneMinus().mul(0.38)),
        );
      })
      .ElseIf(variant.equal(int(3)), () => {
        // The scattered outer stars twinkle after the centre burns out.
        top.assign(pod.mul(6.1).add(13.5));
        lean.assign(branch.mul(5.2).mul(sign(axis)));
        petal.assign(
          vec3(
            cos(az).mul(8.5).mul(rim),
            float(7.7).sub(s.x.mul(12.8)),
            sin(az).mul(7.3).mul(rim),
          ),
        );
        delay.assign(pod.mul(0.37).add(abs(axis).sub(0.5).mul(0.18)));
        paint.assign(mix(primary, heart, step(0.5, s.y)));
        strand.mulAssign(0.54);
        glitter.assign(2.1);
      });
    top.addAssign(seed.sub(0.5).mul(2.6));
    lean.addAssign(seed.sub(0.5).mul(1.4));
    life.mulAssign(s.x.mul(0.25).add(0.81));
    delay.addAssign(seed.mul(0.09));
    flight.assign(top.mul(0.016).add(0.46));
    handoff.assign(
      vec3(lean.mul(width), top, seed.sub(0.5).mul(3.6).sub(centre.mul(3.7))),
    );
    arrival.assign(vec3(handoff.x.mul(0.54), 4.6, handoff.z.mul(0.62)));
    liftGain.assign(0.056);
    // All children inherit what remains of the parent's upward momentum.
    dir.assign(
      arrival
        .div(drag)
        .add(petal.mul(vec3(width, 1, 0.94)).mul(id.mul(0.53).add(0.63))),
    );
    gravity.mulAssign(1.22);
    speed.assign(float(1).div(radius));
    ash.assign(mix(copper, paint, 0.54));
    filament.assign(0.63);
    tip.assign(0.86);
    scatter.assign(0.78);
  },
  burn(particle) {
    const { power, q, s, variant } = particle;
    power.mulAssign(
      smoothstep(0, 0.09, q).mul(0.62).add(0.09).mul(s.x.mul(0.29).add(0.82)),
    );
    If(variant.equal(int(3)), () => {
      const glow = sparkle(
        particle,
        q.mul(s.x.mul(0.93).add(2.15)).add(s.y),
        0.63,
      );
      power.mulAssign(
        mix(1, glow.mul(1.84).add(0.09), smoothstep(0.22, 0.61, q)),
      );
    });
  },
};
