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
import { sparkle } from "../engine/shaders/sparkle.js";

// Sydney 2022: crackling gold willow, sky-blue umbrella and silver waterfall.
// Sydney 2021: white strobe with little independently spinning silver comets.
function burst(q, s, dir) {
  return q.sub(s.z.mul(0.68).add(1.03).add(dir.y.mul(0.19)));
}
export default {
  variants: ["黄绿闪金柳", "天蓝垂伞", "空中银瀑", "白闪银旋风"],
  stars: 1080,
  drag: 1.29,
  gravity: 2.07,
  life: 3.13,
  trail: 1.37,
  shape({
    life,
    model,
    s,
    variant,
    star,
    noiseKey,
    dir,
    delay,
    speed,
    strand,
    gravity,
    filament,
    paint,
    ash,
    copper,
    honey,
    angle,
    tip,
    drag,
    scatter,
    id,
    glitter,
  }) {
    const silverH = vec3(0.79, 0.89, 1);
    life.assign(model.w.mul(s.y.mul(0.16).add(0.84)));
    If(variant.equal(int(0)), () => {
      // One carrier for six crackle grains, all sharing the same fuse.
      const stemH = floor(star.div(6));
      const phiH = stemH.mul(2.399963).add(noiseKey);
      const riseH = stemH.add(0.5).div(90).sub(1);
      const rimH = sqrt(riseH.mul(riseH).oneMinus());
      s.x.assign(fract(stemH.mul(0.754878).add(noiseKey.mul(0.017))));
      s.z.assign(fract(stemH.mul(0.56984).add(noiseKey.mul(0.081))));
      dir.assign(
        vec3(
          rimH.mul(cos(phiH)),
          riseH.mul(0.68).add(0.31),
          rimH.mul(sin(phiH)),
        ),
      );
      delay.assign(s.z.mul(0.04));
      speed.assign(s.x.mul(0.18).add(0.88));
      strand.mulAssign(1.63);
      gravity.mulAssign(1.24);
      filament.mulAssign(1.34);
      paint.assign(vec3(1, 0.69, 0.17));
      ash.assign(mix(copper, honey, 0.62));
    })
      .ElseIf(variant.equal(int(1)), () => {
        // A filled parachute-like cap. Outer stars leave fastest, burn
        // longest and descend sooner than the feather-light central stars.
        const edgeH = sqrt(s.x).toVar();
        const highH = sqrt(s.x.oneMinus()).mul(0.82).sub(s.x.mul(0.11)).toVar();
        dir.assign(
          vec3(edgeH.mul(cos(angle)), highH, edgeH.mul(sin(angle))).add(
            s.sub(0.5).mul(0.061),
          ),
        );
        speed.assign(edgeH.mul(0.18).add(0.91));
        gravity.mulAssign(s.x.mul(1.22).add(0.41));
        life.mulAssign(edgeH.mul(0.27).add(0.74));
        strand.mulAssign(s.x.mul(0.93).add(0.31));
        tip.mulAssign(1.18);
        filament.mulAssign(0.64);
        paint.assign(mix(vec3(0.046, 0.37, 1), vec3(0.31, 0.82, 1), s.z));
        ash.assign(vec3(0.046, 0.28, 1));
      })
      .ElseIf(variant.equal(int(2)), () => {
        // A dark outward throw loses horizontal speed before the silver
        // composition lights. Its wide suspended cloud rains straight down.
        drag.assign(2.88);
        const fallH = sqrt(s.x).toVar();
        dir.assign(
          vec3(
            cos(angle).mul(fallH),
            s.y.mul(0.18).add(0.22).sub(s.x.mul(0.31)),
            sin(angle).mul(fallH),
          ),
        );
        speed.assign(s.z.mul(0.13).add(1.03));
        gravity.mulAssign(1.76);
        strand.mulAssign(1.7);
        life.assign(s.z.mul(0.98).add(2.42));
        scatter.mulAssign(0.34);
        tip.mulAssign(0.72);
        paint.assign(mix(silverH, vec3(1), id));
        ash.assign(silverH);
        glitter.mulAssign(1.47);
      })
      .Else(() => {
        paint.assign(silverH);
        ash.assign(silverH);
        If(star.lessThan(660), () => {
          speed.assign(sqrt(id).mul(0.63).add(0.24));
          tip.mulAssign(1.27);
          strand.mulAssign(0.26);
          filament.mulAssign(0.13);
          paint.assign(vec3(0.99, 0.98, 0.93));
          life.assign(s.y.mul(0.69).add(1.41));
        }).Else(() => {
          const spindleH = floor(star.sub(660).div(12));
          const depthH = spindleH.add(0.5).div(17.5).sub(1);
          const azH = noiseKey.add(spindleH.mul(2.399963));
          dir.assign(
            vec3(
              vec2(cos(azH), sin(azH)).mul(sqrt(depthH.mul(depthH).oneMinus())),
              depthH,
            ),
          );
          s.x.assign(fract(spindleH.mul(0.754878).add(noiseKey.mul(0.017))));
          s.z.assign(fract(spindleH.mul(0.56984).add(noiseKey.mul(0.081))));
          speed.assign(s.x.mul(0.31).add(0.73));
          delay.assign(s.z.mul(0.07));
          gravity.mulAssign(0.55);
          strand.mulAssign(0.47);
          scatter.mulAssign(0.48);
          life.assign(s.z.mul(0.58).add(1.68));
        });
      });
  },
  motion({
    variant,
    q,
    s,
    dir,
    radius,
    angle,
    id,
    pos,
    coast,
    paint,
    ash,
    star,
    radialSpeed,
  }) {
    If(variant.equal(int(0)), () => {
      const ageH = max(0, burst(q, s, dir)).toVar();
      const outH = exp(ageH.mul(-3.7));
      const jetH = radius
        .mul(vec3(cos(angle), sin(angle), id.mul(2).sub(1)))
        .mul(s.y.mul(0.081).add(0.043))
        .toVar();
      pos.addAssign(
        jetH.mul(
          outH.oneMinus().add(
            outH
              .mul(3.7)
              .mul(coast)
              .mul(smoothstep(0, 0.03, ageH)),
          ),
        ),
      );
      const glitterH = mix(
        vec3(0.14, 1, 0.23),
        vec3(1, 0.88, 0.14),
        step(0.5, id),
      ).toVar();
      paint.assign(mix(paint, glitterH, smoothstep(0.09, 0.31, ageH)));
      ash.assign(mix(ash, glitterH, smoothstep(0.21, 0.42, ageH).mul(0.79)));
    }).ElseIf(variant.equal(int(3)).and(star.greaterThanEqual(660)), () => {
      // Each spinning charge turns about its own axis, with exhaust
      // inheriting tangential velocity at the moment of emission.
      const acrossH = normalize(vec3(dir.y.negate(), dir.x, 0)).toVar();
      const upH = cross(dir, acrossH).toVar();
      const spinH = step(0.5, s.x).mul(2).sub(1).mul(s.z.mul(5).add(10));
      const decayH = exp(q.mul(-0.86));
      const phaseH = spinH
        .mul(decayH.oneMinus())
        .div(0.86)
        .add(s.x.mul(6.28))
        .add(s.y.sub(0.5).mul(0.48));
      const turnH = acrossH.mul(cos(phaseH)).add(upH.mul(sin(phaseH)));
      const tangentH = upH.mul(cos(phaseH)).sub(acrossH.mul(sin(phaseH)));
      const plumeH = radius.mul(s.y.mul(0.068).add(0.086));
      const slipH = plumeH
        .mul(decayH)
        .mul(turnH.mul(0.86).add(decayH.oneMinus().mul(spinH).mul(tangentH)));
      pos.addAssign(
        plumeH.mul(decayH.oneMinus()).mul(turnH).add(slipH.mul(coast)),
      );
      dir.assign(dir.mul(radialSpeed).add(slipH));
      radialSpeed.assign(1);
    });
  },
  burn(particle) {
    const { variant, q, id, s, dir, star, power } = particle;
    If(variant.equal(int(0)), () => {
      const glow = sparkle(
        particle,
        q.mul(id.mul(0.84).add(1.95)).add(s.y),
        0.44,
      );
      const splitH = burst(q, s, dir);
      const pulseH = smoothstep(-0.04, 0.04, splitH).mul(
        smoothstep(0.04, 0.13, splitH).oneMinus(),
      );
      const leaderH = step(0.5, float(uint(star).mod(uint(6))))
        .oneMinus()
        .toVar();
      power.mulAssign(
        mix(
          leaderH.mul(1.54),
          glow.mul(1.77).add(0.12),
          smoothstep(0, 0.09, splitH),
        ).add(pulseH.mul(0.79)),
      );
    })
      .ElseIf(variant.equal(int(1)), () => {
        power.mulAssign(smoothstep(0.03, 0.59, q).mul(0.73).add(0.19));
      })
      .ElseIf(variant.equal(int(2)), () => {
        const rainH = s.z.mul(0.41).add(0.49).add(dir.x.mul(0.11));
        power.mulAssign(
          smoothstep(rainH, rainH.add(0.16), q)
            .mul(0.68)
            .add(0.006)
            .mul(id.mul(0.49).add(0.73)),
        );
      })
      .ElseIf(star.lessThan(660), () => {
        const glow = sparkle(
          particle,
          q.mul(s.z.mul(1.12).add(2.04)).add(id),
          0.46,
        );
        power.mulAssign(
          glow
            .mul(2.48)
            .add(0.034)
            .mul(smoothstep(0.21, 0.59, q)),
        );
      })
      .Else(() => {
        power.mulAssign(smoothstep(0.32, 0.86, q).mul(0.18).add(0.36));
      });
  },
};
