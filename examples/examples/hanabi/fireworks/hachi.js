import {
  If,
  abs,
  cos,
  cross,
  exp,
  float,
  floor,
  fract,
  int,
  mix,
  normalize,
  sign,
  sin,
  smoothstep,
  sqrt,
  step,
  uint,
  vec2,
  vec3,
} from "three/tsl";

// A carrier opens into a directional spray. Both the displacement and the
// light use the age at emission, including on a grain left behind the break.
function forkClock({ q, s, variant, dir }) {
  const sprout = q.sub(s.z.mul(0.42).add(0.61)).toVar();
  If(variant.equal(int(3)), () => {
    sprout.subAssign(dir.y.add(1).mul(0.32));
  });
  return sprout;
}

export default {
  variants: ["蜂羽小割", "双翅小割", "垂藤花穗", "追开孔雀"],
  stars: 576,
  drag: 1.56,
  gravity: 1.25,
  life: 2.93,
  trail: 1.06,
  shape({
    star,
    noiseKey,
    dir,
    s,
    delay,
    speed,
    life,
    model,
    variant,
    gravity,
    strand,
    paint,
    honey,
    ash,
    copper,
    scatter,
  }) {
    // All 36 stars in a spray travel as one until their common fuse burns out.
    const pod = floor(star.div(36));
    const az = pod
      .mul(2.399963)
      .add(noiseKey)
      .add(sin(pod.mul(4.73).add(noiseKey)).mul(0.085));
    const z = pod.add(0.5).div(8).sub(1);
    dir.assign(vec3(sqrt(z.mul(z).oneMinus()).mul(vec2(cos(az), sin(az))), z));
    s.x.assign(fract(pod.mul(0.754878).add(noiseKey.mul(0.037))));
    s.z.assign(fract(pod.mul(0.56984).add(noiseKey.mul(0.081))));
    delay.assign(s.x.mul(0.023));
    speed.assign(s.x.mul(0.161).add(0.53));
    life.assign(model.w.mul(s.y.mul(0.17).add(0.87)));
    If(variant.equal(int(2)), () => {
      speed.mulAssign(1.15);
      gravity.mulAssign(1.35);
      strand.mulAssign(1.45);
    });
    If(variant.equal(int(3)), () => {
      life.addAssign(dir.y.add(1).mul(0.32));
    });
    paint.assign(mix(honey, vec3(1, 0.86, 0.57), s.x));
    ash.assign(copper);
    scatter.mulAssign(1.25);
  },
  motion(particle) {
    const {
      dir,
      s,
      star,
      id,
      paint,
      primary,
      secondary,
      variant,
      heart,
      pos,
      radius,
      coast,
      ash,
      copper,
    } = particle;
    const sprout = forkClock(particle);
    If(sprout.greaterThan(0), () => {
      // An orthonormal plane at each tip, rolled independently in 3D.
      const tangent = normalize(vec3(dir.y.negate(), dir.x, 0)).toVar();
      const roll = s.x.sub(0.5).mul(5.97);
      const across = tangent
        .mul(cos(roll))
        .add(cross(dir, tangent).mul(sin(roll)));
      const normalAxis = cross(dir, across);
      const wing = float(uint(star).mod(uint(36)))
        .add(s.y)
        .div(18)
        .sub(1)
        .toVar();
      const spreadAngle = wing.mul(0.93).toVar();
      const thickness = id.sub(0.5).mul(0.34);
      const thrust = s.y.mul(0.146).add(0.26).toVar();
      paint.assign(mix(primary, secondary, step(0.53, s.z)));
      If(variant.equal(int(1)), () => {
        spreadAngle.assign(
          s.y.mul(0.18).add(0.34).mul(sign(wing)).add(wing.mul(0.59)),
        );
        paint.assign(mix(primary, secondary, step(0, wing)));
      });
      const spray = dir
        .mul(cos(spreadAngle))
        .add(across.mul(sin(spreadAngle)))
        .add(normalAxis.mul(thickness))
        .toVar();
      If(variant.equal(int(2)), () => {
        spray.assign(
          dir
            .mul(0.31)
            .add(across.mul(wing.mul(0.39)))
            .add(normalAxis.mul(thickness))
            .sub(vec3(0, 0.91, 0)),
        );
        thrust.mulAssign(id.mul(0.47).add(0.72));
        paint.assign(mix(primary, heart, smoothstep(0.32, 0.9, sprout)));
      });
      If(variant.equal(int(3)), () => {
        const arc = wing.mul(1.62);
        spray.assign(
          dir.mul(0.61).add(
            across
              .mul(sin(arc))
              .add(normalAxis.mul(cos(arc)))
              .mul(0.78),
          ),
        );
        paint.assign(
          mix(primary, secondary, smoothstep(0.51, 0.62, abs(wing))),
        );
      });
      // Add only the secondary impulse. The moving carrier already supplies
      // its velocity, gravity and wind. Detached grains inherit both speeds.
      const jet = exp(sprout.mul(-2.68));
      pos.addAssign(
        spray
          .mul(radius)
          .mul(thrust)
          .mul(
            jet.oneMinus().add(
              jet
                .mul(2.68)
                .mul(coast)
                .mul(smoothstep(0, 0.051, sprout)),
            ),
          ),
      );
      ash.assign(mix(copper, paint, 0.76));
    });
  },
  burn(particle) {
    const { lane, size, power } = particle;
    const sprout = forkClock(particle);
    // Before separation the 36 co-located tips read as a single soft comet.
    const opened = smoothstep(0, 0.105, sprout);
    If(lane.lessThan(1.5), () => {
      size.mulAssign(mix(1.58, 0.92, opened));
      power.mulAssign(mix(0.051, 0.97, opened));
    }).Else(() => {
      power.mulAssign(mix(0.046, 1.08, opened));
    });
  },
};
