import {
  If,
  cos,
  exp,
  float,
  floor,
  fract,
  int,
  mix,
  sin,
  smoothstep,
  sqrt,
  step,
  uint,
  vec2,
  vec3,
} from "three/tsl";

// Senrin: one shell carries 21 daughter blooms, each on its own short fuse.
function splitAge(q, s) {
  return q.sub(s.z.mul(0.32).add(0.67));
}

export default {
  variants: ["千轮", "花环", "双生千轮", "星潮"],
  stars: 1512,
  drag: 1.37,
  gravity: 1.15,
  life: 2.75,
  trail: 0.73,
  shape({
    star,
    noiseKey,
    s,
    dir,
    speed,
    life,
    fadeStart,
    delay,
    variant,
    paint,
    honey,
    ash,
    copper,
    tip,
  }) {
    const pod = floor(star.div(72));
    const az = pod.mul(2.39996).add(noiseKey);
    // One drag and wind sample per carrier. Keep s.y for individual petals.
    s.x.assign(fract(pod.mul(0.754878).add(noiseKey.mul(0.0137))));
    s.z.assign(fract(sin(az).mul(143.17)));
    const depth = pod.add(0.5).div(10.5).sub(1);
    dir.assign(
      vec3(
        sqrt(depth.mul(depth).oneMinus()).mul(vec2(cos(az), sin(az))),
        depth,
      ),
    );
    speed.assign(s.x.mul(0.14).add(0.71));
    life.assign(s.z.mul(0.32).add(2.17).add(s.y.mul(0.078)));
    fadeStart.assign(0.84);
    delay.assign(0);
    If(variant.equal(int(1)), () => {
      dir.assign(
        vec3(
          cos(az),
          sin(az).mul(0.91),
          sin(az).mul(0.41).add(depth.mul(0.21)),
        ),
      );
      speed.assign(0.88);
      delay.assign(fract(az.mul(0.159155)).mul(0.37));
    });
    If(variant.equal(int(2)), () => {
      const wing = float(uint(pod).mod(uint(2)))
        .mul(2)
        .sub(1);
      dir.assign(vec3(wing.mul(0.52), wing.mul(0.22), 0).add(dir.mul(0.47)));
      delay.assign(wing.add(1).mul(0.23));
    });
    If(variant.equal(int(3)), () => {
      delay.assign(dir.y.oneMinus().mul(0.59));
    });
    paint.assign(honey);
    ash.assign(copper);
    tip.mulAssign(0.8);
  },
  motion({
    q,
    s,
    star,
    angle,
    id,
    coast,
    radius,
    variant,
    pos,
    paint,
    primary,
    secondary,
    heart,
    ash,
  }) {
    const subTime = splitAge(q, s).toVar();
    If(subTime.greaterThan(0), () => {
      const groupId = floor(star.div(72));
      const a = angle.add(id.sub(0.5).mul(0.35));
      const z = float(uint(star).mod(uint(72)))
        .add(0.5)
        .div(36)
        .sub(1)
        .toVar();
      subTime.addAssign(coast.mul(smoothstep(0, 0.045, subTime)));
      const extent = radius
        .mul(exp(subTime.mul(-3.2)).oneMinus())
        .mul(s.y.mul(0.085).add(0.119).add(id.mul(0.038)))
        .toVar();
      If(variant.equal(int(3)), () => {
        extent.mulAssign(s.x.mul(0.21).add(0.79));
      });
      pos.addAssign(
        vec3(sqrt(z.mul(z).oneMinus()).mul(vec2(cos(a), sin(a))), z).mul(
          extent,
        ),
      );
      paint.assign(mix(primary, secondary, step(0.31, sin(groupId.mul(9.3)))));
      paint.assign(mix(paint, heart, step(0.93, cos(groupId.mul(1.4)))));
      ash.assign(paint.mul(0.76));
    });
  },
  burn({ star, power, q, s }) {
    const carrier = step(0.5, float(uint(star).mod(uint(72)))).oneMinus();
    power.mulAssign(
      mix(carrier.mul(0.19), 0.94, smoothstep(0, 0.071, splitAge(q, s))),
    );
  },
};
