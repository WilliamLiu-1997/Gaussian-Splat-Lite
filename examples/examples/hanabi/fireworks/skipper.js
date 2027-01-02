import {
  If,
  abs,
  float,
  floor,
  fract,
  int,
  min,
  mix,
  round,
  sign,
  smoothstep,
  uint,
  vec3,
} from "three/tsl";
// A low carrier throws a shallow stream across its neighbour. Individual
// grains separate in depth, skim through the apex and fall under gravity.
export default {
  ground: true,
  stars: 360,
  drag: 0.68,
  gravity: 5.96,
  life: 2.06,
  trail: 0.84,
  variants: ["掠水金梭", "回头浪", "双层侧抛", "雁行越岸"],
  shape({
    base,
    span,
    star,
    s,
    delay,
    variant,
    flight,
    handoff,
    arrival,
    liftGain,
    dir,
    id,
    noiseKey,
    speed,
    radius,
    drag,
    life,
    paint,
    primary,
    secondary,
    ash,
    honey,
    tip,
    glitter,
    filament,
  }) {
    const axis = round(base.x.div(span.mul(0.978)).add(2.5)).sub(2.5);
    const pod = floor(star.div(90));
    const odd = float(uint(pod).mod(uint(2))).toVar();
    const side = sign(axis).negate().toVar();
    const liftY = pod.mul(1.4).add(8).toVar();
    const run = float(1.36).toVar();
    const climb = s.x.mul(5.3).add(17).toVar();
    delay.assign(pod.mul(0.164).add(float(2.5).sub(abs(axis)).mul(0.19)));
    If(variant.equal(int(1)), () => {
      side.mulAssign(odd.mul(2).oneMinus());
      run.assign(odd.mul(0.38).add(0.98));
      liftY.assign(float(13).sub(odd.mul(6)));
      // Short outward replies belong only to the paired return wave.
      If(abs(axis).greaterThan(2).and(axis.mul(side).greaterThan(0)), () => {
        run.mulAssign(0.34);
      });
      climb.assign(odd.mul(15).add(8).add(s.y.mul(5)));
      delay.assign(pod.mul(0.22).add(axis.add(2.5).mul(0.047)));
    })
      .ElseIf(variant.equal(int(2)), () => {
        liftY.assign(odd.mul(10.6).add(6));
        run.assign(float(1.55).sub(odd.mul(0.7)));
        climb.assign(s.x.mul(6).add(17).sub(odd.mul(7)));
        delay.assign(
          floor(pod.mul(0.5)).mul(0.34).add(abs(axis).sub(0.5).mul(0.2)),
        );
      })
      .ElseIf(variant.equal(int(3)), () => {
        // One continuous rightward chase, including the last station.
        side.assign(1);
        run.assign(float(1.73).sub(pod.mul(0.31)));
        liftY.assign(float(14).sub(pod.mul(2.7)));
        climb.assign(s.x.mul(5.7).add(14));
        delay.assign(pod.mul(0.08));
      });
    const width = min(29, span);
    flight.assign(liftY.mul(0.013).add(0.31));
    handoff.assign(
      vec3(side.mul(width).mul(0.078), liftY, pod.mul(1.4).sub(2)),
    );
    arrival.assign(vec3(handoff.x.div(flight), 6, handoff.z.div(flight)));
    liftGain.assign(0.048);
    dir.assign(
      vec3(
        side.mul(width).mul(run).mul(s.z.mul(0.41).add(0.78)),
        climb,
        id.sub(0.5).mul(7.9),
      ).div(24),
    );
    const fuseS = fract(noiseKey.mul(0.053).add(pod.mul(0.754878)));
    delay.addAssign(fuseS.mul(0.049));
    speed.assign(fuseS.mul(2.52).add(22.7).div(radius));
    dir.addAssign(arrival.div(drag.mul(24)));
    life.mulAssign(s.z.mul(0.22).add(0.84));
    paint.assign(mix(primary, secondary, odd));
    ash.assign(mix(honey, paint, 0.52));
    tip.assign(0.76);
    glitter.assign(1.55);
    filament.assign(0.57);
  },
  burn({ power, q, pos }) {
    power.mulAssign(
      smoothstep(0, 0.13, q)
        .mul(0.67)
        .mul(smoothstep(0, 2.1, pos.y)),
    );
  },
};
