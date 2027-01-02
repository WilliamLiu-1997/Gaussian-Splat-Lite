import {
  If,
  cos,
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
  step,
  vec3,
} from "three/tsl";
import { sparkle } from "../engine/shaders/sparkle.js";
// Swimming stars corkscrew out of a single short-lived ball.
export default {
  variants: ["游蜂", "群蜂分流", "飞旋", "流萤"],
  stars: 196,
  drag: 1.43,
  gravity: 1.34,
  life: 2.74,
  trail: 0.79,
  shape({
    speed,
    s,
    gravity,
    paint,
    primary,
    secondary,
    ash,
    tip,
    variant,
    star,
    noiseKey,
    dir,
    delay,
    id,
    strand,
  }) {
    speed.mulAssign(s.x.mul(0.39).add(0.43));
    gravity.mulAssign(s.z.mul(0.59).add(0.71));
    paint.assign(mix(primary, secondary, step(0.69, s.z)));
    ash.assign(paint.mul(0.76));
    tip.mulAssign(1.31);
    If(variant.equal(int(1)), () => {
      const groupB = floor(star.div(14));
      const hive = groupB.mul(2.39996).add(noiseKey);
      const riseB = groupB.add(0.5).div(7).sub(1);
      const edgeB = sqrt(riseB.mul(riseB).oneMinus());
      dir.assign(
        normalize(
          vec3(cos(hive).mul(edgeB), riseB, sin(hive).mul(edgeB)).add(
            s.sub(0.5).mul(0.23),
          ),
        ),
      );
      speed.assign(
        fract(groupB.mul(0.618).add(noiseKey.mul(0.117)))
          .mul(0.31)
          .add(0.52),
      );
    });
    If(variant.equal(int(2)), () => {
      dir.y.mulAssign(0.56);
      speed.mulAssign(0.84);
    });
    If(variant.equal(int(3)), () => {
      delay.addAssign(id.mul(0.62));
      strand.mulAssign(0.44);
    });
  },
  motion({ q, id, s, star, radius, variant, dir, extraVelocity, pos, coast }) {
    // Differentiate both the widening orbit and its rotation at release.
    // A detached grain no longer follows the powered turn of its parent.
    const buzzB = max(0, q.sub(0.23).sub(id.mul(0.39)));
    const decayB = exp(buzzB.mul(-0.93));
    const turnB = decayB.oneMinus().mul(s.x.mul(9.6).add(8.2)).add(star);
    const rateB = decayB.mul(0.93).mul(s.x.mul(9.6).add(8.2));
    const vB = min(1, buzzB.div(0.48));
    const spanB = radius.mul(s.z.mul(0.104).add(0.071));
    const reachB = spanB
      .mul(vB)
      .mul(vB)
      .mul(float(3).sub(vB.mul(2)));
    const growthB = spanB.mul(6).mul(vB).mul(vB.oneMinus()).div(0.48);
    const jetB = vec3(
      sin(turnB),
      cos(turnB.mul(0.73)),
      sin(turnB.mul(1.31)),
    ).toVar();
    const tangentB = vec3(
      cos(turnB),
      sin(turnB.mul(0.73)).mul(-0.73),
      cos(turnB.mul(1.31)).mul(1.31),
    ).toVar();
    If(variant.equal(int(2)), () => {
      jetB.assign(
        vec3(cos(turnB.mul(0.52)), sin(turnB), cos(turnB.mul(1.26))).mul(1.54),
      );
      tangentB.assign(
        vec3(
          sin(turnB.mul(0.52)).mul(-0.52),
          cos(turnB),
          sin(turnB.mul(1.26)).mul(-1.26),
        ).mul(1.54),
      );
    });
    jetB.addAssign(dir.mul(s.y.mul(0.34).add(0.87)));
    extraVelocity.assign(
      growthB.mul(jetB).add(reachB.mul(rateB).mul(tangentB)),
    );
    pos.addAssign(reachB.mul(jetB).add(extraVelocity.mul(coast)));
  },
  burn(particle) {
    const { power, q, id, variant, s } = particle;
    power.mulAssign(
      smoothstep(0.21, 0.42, q.sub(id.mul(0.39)))
        .mul(0.74)
        .add(0.26),
    );
    If(variant.equal(int(3)), () => {
      const glow = sparkle(
        particle,
        q.mul(s.x.mul(0.61).add(1.32)).add(id),
        0.56,
      );
      power.mulAssign(glow.mul(2.16).add(0.095));
    });
  },
};
