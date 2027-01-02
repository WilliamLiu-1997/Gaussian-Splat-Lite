import {
  If,
  cos,
  exp,
  float,
  int,
  min,
  mix,
  sin,
  step,
  uint,
  vec3,
} from "three/tsl";
// Successive sparks are emitted tangentially. Already released grains drift freely.
export default {
  ground: true,
  stars: 624,
  drag: 1.47,
  gravity: 1.24,
  life: 1.18,
  trail: 0.68,
  variants: ["双臂旋花", "六瓣风车", "同心逆转", "双色旋泉"],
  shape({
    star,
    base,
    span,
    radius,
    handoff,
    flight,
    variant,
    delay,
    spiral,
    s,
    noiseKey,
    dir,
    life,
    speed,
    strand,
    paint,
    primary,
    secondary,
    ash,
    copper,
    tip,
    glitter,
    filament,
    scatter,
  }) {
    const arm = float(uint(star).mod(uint(6))).toVar();
    const spin = step(0, base.x).mul(2).oneMinus().toVar();
    const disk = min(span.mul(0.49), radius.mul(0.62)).toVar();
    const phase0 = arm.mul(Math.PI).toVar();
    const turnRate = float(4.7).toVar();
    const second = step(3, arm);
    // Each spinning arm is fed by a comet from the same point below the hub.
    handoff.y.assign(disk.add(4.2));
    flight.assign(disk.mul(0.014).add(0.38));
    If(variant.equal(int(1)), () => {
      phase0.assign(arm.mul(1.047198));
      turnRate.assign(2.96);
    })
      .ElseIf(variant.equal(int(2)), () => {
        spin.mulAssign(second.mul(2).oneMinus());
        phase0.assign(arm.mul(2.094395));
        disk.mulAssign(second.mul(0.46).oneMinus());
      })
      .ElseIf(variant.equal(int(3)), () => {
        spin.mulAssign(second.mul(2).oneMinus());
        phase0.assign(arm.mul(2.094395));
        base.x.addAssign(second.sub(0.5).mul(disk));
        disk.mulAssign(0.54);
      });
    delay.assign(spiral.mul(2.16));
    // The rotor spins up smoothly, then slows as the thrust tails off.
    const rampW = delay.sub(exp(delay.mul(-5.55)).oneMinus().mul(0.18)).toVar();
    const theta = phase0
      .add(
        spin
          .mul(turnRate)
          .mul(rampW)
          .mul(float(1.17).sub(delay.mul(0.062))),
      )
      .add(s.x.sub(0.5).mul(0.087))
      .toVar();
    const tiltW = sin(noiseKey).mul(0.22);
    dir.assign(
      vec3(
        cos(theta),
        sin(theta),
        tiltW.mul(cos(theta)).add(s.z.sub(0.5).mul(0.14)),
      ),
    );
    life.mulAssign(s.y.mul(0.31).add(0.79));
    handoff.addAssign(
      vec3(dir.y, dir.x.negate(), 0).mul(spin).mul(disk).mul(0.17),
    );
    speed.assign(s.y.mul(0.15).add(1.04).mul(disk).div(radius));
    If(variant.equal(int(3)), () => {
      // Twin angled jets revolve about vertical axes, each with a
      // slightly different cone angle and a rising core of bright spray.
      const flareW = s.y.mul(0.69).add(0.21);
      dir.assign(
        vec3(
          flareW.mul(cos(theta)),
          float(1.83).sub(flareW.mul(0.82)),
          flareW.mul(sin(theta)),
        ),
      );
      dir.x.addAssign(second.sub(0.5).mul(0.52));
      handoff.assign(vec3(0, 0, 0));
      flight.assign(0);
      delay.addAssign(second.mul(0.12));
      speed.assign(s.z.mul(0.43).add(1.65).mul(disk).div(radius));
      strand.mulAssign(1.23);
    });
    paint.assign(mix(primary, secondary, second));
    ash.assign(mix(paint, copper, 0.44));
    tip.assign(0.72);
    glitter.assign(1.36);
    filament.assign(0.52);
    scatter.assign(0.57);
  },
};
