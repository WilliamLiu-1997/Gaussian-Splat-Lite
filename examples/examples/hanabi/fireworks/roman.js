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
  uint,
  vec3,
} from "three/tsl";
// Successive beads from three Roman candles. Each compact head has only
// a short fringe of hot metal, leaving dark gaps between shots.
export default {
  ground: true,
  stars: 144,
  drag: 0.98,
  gravity: 3.25,
  life: 1.54,
  trail: 0.36,
  variants: ["连珠三叠", "交错珠链", "孔雀点翠", "回旋彩珠"],
  shape({
    base,
    span,
    star,
    delay,
    variant,
    dir,
    s,
    noiseKey,
    speed,
    radius,
    life,
    gravity,
    paint,
    primary,
    secondary,
    heart,
    ash,
    honey,
    tip,
    filament,
    scatter,
  }) {
    const station = round(base.x.div(span.mul(0.978)).add(2.5)).toVar();
    const shot = floor(star.div(8));
    const beat = floor(shot.div(3));
    const tube = shot.sub(beat.mul(3)).sub(1);
    const odd = float(uint(beat).mod(uint(2))).toVar();
    const bank = sign(station.sub(2.5));
    const width = min(28, span);
    const rake = tube.mul(0.04).toVar();
    const reach = float(46).sub(beat.mul(3.1)).toVar();
    const depth = tube.mul(1.6).toVar();
    delay.assign(
      beat.mul(0.32).add(tube.add(1).mul(0.084)).add(station.mul(0.061)),
    );
    If(variant.equal(int(1)), () => {
      rake.assign(tube.mul(-0.42).add(odd.sub(0.5).mul(0.15)));
      reach.assign(odd.mul(8).add(37));
      delay.assign(beat.mul(0.29).add(abs(station.sub(2.5)).mul(0.135)));
    })
      .ElseIf(variant.equal(int(2)), () => {
        rake.assign(tube.mul(beat.mul(0.051).add(0.16)));
        reach.assign(beat.mul(3.9).add(28).sub(abs(tube).mul(4)));
        delay.assign(
          beat
            .mul(0.31)
            .add(abs(tube).mul(0.19))
            .add(
              float(2.5)
                .sub(abs(station.sub(2.5)))
                .mul(0.11),
            ),
        );
      })
      .ElseIf(variant.equal(int(3)), () => {
        const yaw = bank.mul(beat.mul(0.86).add(tube.mul(2.0944)));
        rake.assign(cos(yaw).mul(0.28));
        depth.assign(sin(yaw).mul(7));
        delay.assign(
          beat.mul(0.3).add(tube.add(1).mul(0.08)).add(bank.add(1).mul(0.16)),
        );
      });
    base.x.addAssign(width.mul(tube).mul(0.145));
    dir.assign(
      vec3(
        rake.mul(width).add(s.x.sub(0.5).mul(0.29)),
        reach.add(s.y.sub(0.5).mul(0.41)),
        depth,
      ).div(30),
    );
    const fuseR = fract(noiseKey.mul(0.067).add(shot.mul(0.754878)));
    speed.assign(fuseR.mul(2.38).add(28.8).div(radius));
    delay.addAssign(fuseR.mul(0.043));
    life.mulAssign(fuseR.mul(0.27).add(0.82));
    gravity.mulAssign(1.27);
    paint.assign(mix(primary, secondary, odd));
    If(tube.equal(0), () => {
      paint.assign(heart);
    });
    ash.assign(mix(honey, paint, 0.67));
    tip.assign(1.72);
    filament.assign(0.27);
    scatter.assign(0.62);
  },
  burn({ power, q, tint, honey, phase }) {
    power.mulAssign(smoothstep(0.06, 0.24, q).mul(0.75));
    tint.assign(mix(tint, honey, smoothstep(0.57, 0.93, phase).mul(0.46)));
  },
};
