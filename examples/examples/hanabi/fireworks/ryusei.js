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
  normalize,
  sin,
  smoothstep,
  sqrt,
  step,
  uint,
  vec2,
  vec3,
} from "three/tsl";

// Shooting stars hidden in a full-sized break. A group of five small points
// carries the velocity of one star until it sheds its stream of satellites.
function release(s, dir) {
  return s.z.mul(0.24).add(0.74).add(dir.y.mul(0.27));
}
export default {
  variants: ["蓝芯流星菊", "银星侧分", "锦冠飞星", "银龙星雨"],
  stars: 1320,
  drag: 1.31,
  gravity: 1.43,
  life: 3.54,
  trail: 1.64,
  shape({
    star,
    dir,
    angle,
    speed,
    s,
    life,
    model,
    strand,
    ash,
    primary,
    copper,
    variant,
    paint,
    secondary,
    gravity,
    glitter,
    noiseKey,
    delay,
  }) {
    If(star.lessThan(720), () => {
      // The last 600 indices belong to the later split. Cover both poles here.
      const poleR = star.add(0.5).div(360).sub(1);
      dir.assign(
        vec3(
          sqrt(poleR.mul(poleR).oneMinus()).mul(vec2(cos(angle), sin(angle))),
          poleR,
        ),
      );
      speed.assign(s.y.mul(0.038).add(0.981));
      life.assign(model.w.mul(s.x.mul(0.065).add(0.955)));
      strand.mulAssign(1.14);
      ash.assign(mix(primary, copper, 0.63));
      If(variant.equal(int(1)), () => {
        speed.mulAssign(0.54);
        paint.assign(secondary);
        strand.mulAssign(0.38);
      });
      If(variant.equal(int(2)), () => {
        gravity.mulAssign(1.7);
        glitter.mulAssign(1.8);
        strand.mulAssign(1.37);
      });
      If(variant.equal(int(3)), () => {
        speed.mulAssign(0.85);
        ash.assign(vec3(0.89, 0.96, 1));
      });
    }).Else(() => {
      const flock = floor(star.sub(720).div(5));
      s.assign(
        fract(vec3(0.755, 0.613, 0.443).mul(flock).add(noiseKey.mul(0.0131))),
      );
      const bearing = flock.mul(2.39996).add(noiseKey);
      const alt = flock.add(0.5).div(60).sub(1);
      const rimR = sqrt(max(0, alt.mul(alt).oneMinus()));
      dir.assign(vec3(rimR.mul(cos(bearing)), alt, rimR.mul(sin(bearing))));
      speed.assign(s.z.mul(0.085).add(0.34));
      If(variant.equal(int(1)), () => {
        speed.assign(s.y.mul(0.18).add(0.62));
      });
      If(variant.equal(int(2)), () => {
        speed.addAssign(0.17);
        dir.y.assign(alt.mul(0.83).add(0.18));
      });
      If(variant.equal(int(3)), () => {
        speed.assign(s.y.mul(0.27).add(0.66));
        dir.y.assign(alt.mul(0.51).add(0.26));
      });
      strand.assign(0.81);
      delay.assign(s.x.mul(0.024));
      life.assign(model.w.mul(s.x.mul(0.14).add(0.89)));
      paint.assign(secondary);
      ash.assign(secondary.mul(0.68));
    });
  },
  motion({ star, q, s, dir, id, variant, pos, radius, coast, paint, heart }) {
    If(star.greaterThanEqual(720), () => {
      const splitTime = max(0, q.sub(release(s, dir)));
      const finger = float(uint(star).mod(uint(5)))
        .sub(2)
        .add(id.sub(0.5).mul(0.36))
        .toVar();
      const tangent = normalize(vec3(dir.z.negate(), 0, dir.x)).toVar();
      const jet = dir
        .mul(id.mul(0.1).add(0.18))
        .add(tangent.mul(0.061).mul(finger))
        .toVar();
      If(variant.equal(int(1)), () => {
        jet.assign(tangent.mul(0.344).add(dir.mul(0.076).mul(finger)));
      });
      If(variant.equal(int(2)), () => {
        jet.y.subAssign(s.x.mul(0.135).add(0.19));
      });
      If(variant.equal(int(3)), () => {
        jet.assign(
          vec3(finger.mul(0.07), s.y.mul(0.35).add(-0.44), dir.z.mul(0.18)),
        );
      });
      const brake = exp(splitTime.mul(-1.83));
      pos.addAssign(
        jet.mul(radius).mul(
          brake.oneMinus().add(
            brake
              .mul(1.83)
              .mul(coast)
              .mul(smoothstep(0, 0.055, splitTime)),
          ),
        ),
      );
      paint.assign(
        mix(
          paint,
          heart,
          smoothstep(0.04, 0.43, splitTime).mul(step(0.5, abs(finger))),
        ),
      );
    });
  },
  burn({ star, q, s, dir, power }) {
    If(star.greaterThanEqual(720), () => {
      const detached = smoothstep(-0.03, 0.18, q.sub(release(s, dir)));
      power.mulAssign(
        mix(
          step(0.5, float(uint(star).mod(uint(5)))).oneMinus(),
          1.19,
          detached,
        ),
      );
    });
  },
};
