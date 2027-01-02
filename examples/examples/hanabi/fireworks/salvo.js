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
  step,
  uint,
  vec3,
} from "three/tsl";
// Seconds, before the individual 0–57 ms fuse variation.
export const sweep = { step: 0.11, turn: 0.89, rank: 0.073 };

// Two four-shot salutes per station. A comet shares a course and a fuse
// with its grains, while the adjoining station answers on the offbeat.
export default {
  ground: true,
  stars: 96,
  drag: 0.86,
  gravity: 3.16,
  life: 2.03,
  trail: 1.58,
  variants: ["错扇追风", "双翼回扫", "合掌穿花", "阶梯流星"],
  shape({
    base,
    span,
    star,
    noiseKey,
    delay,
    variant,
    s,
    dir,
    radius,
    speed,
    gravity,
    life,
    paint,
    primary,
    secondary,
    ash,
    copper,
    tip,
    filament,
    scatter,
    glitter,
  }) {
    const station = round(base.x.div(span.mul(0.978)).add(2.5));
    const axis = station.sub(2.5);
    const wing = sign(axis);
    const odd = float(uint(station).mod(uint(2))).toVar();
    const jet = floor(star.div(12));
    const volley = floor(jet.mul(0.25));
    const rank = jet.sub(volley.mul(4));
    const progress = rank.div(3);
    const flip = volley.mul(2).oneMinus();
    const fuse = fract(jet.mul(0.75488).add(noiseKey.mul(0.029)));
    const run = odd
      .mul(2)
      .oneMinus()
      .mul(flip)
      .mul(progress.mul(0.88).add(0.16))
      .toVar();
    const rise = float(52).sub(progress.mul(10)).sub(volley.mul(4)).toVar();
    delay.assign(
      rank
        .mul(0.15)
        .add(odd.mul(0.39))
        .add(volley.mul(float(0.96).sub(odd.mul(0.38)))),
    );
    If(variant.equal(int(1)), () => {
      // The second pass retraces the first at a steeper angle.
      run.assign(
        wing
          .mul(flip)
          .mul(progress.mul(1.74).sub(0.87))
          .mul(volley.mul(0.4).oneMinus()),
      );
      rise.assign(volley.mul(10).add(43).sub(abs(run).mul(3)));
      delay.assign(
        abs(axis).sub(0.5).mul(0.16).add(volley.mul(0.72)).add(rank.mul(0.138)),
      );
    })
      .ElseIf(variant.equal(int(2)), () => {
        run.assign(
          wing
            .negate()
            .mul(flip)
            .mul(float(1.32).sub(rank.mul(0.24))),
        );
        rise.assign(rank.mul(4.1).add(39));
        delay.assign(
          float(2.5)
            .sub(abs(axis))
            .mul(0.22)
            .add(volley.mul(0.68))
            .add(rank.mul(0.13)),
        );
      })
      .ElseIf(variant.equal(int(3)), () => {
        run.assign(flip.mul(float(0.84).sub(rank.mul(0.18))));
        rise.assign(rank.mul(5.4).add(38));
        // Let all four rightward comets clear station 5 before it replies.
        delay.assign(
          mix(station, float(5).sub(station), volley)
            .mul(sweep.step)
            .add(volley.mul(sweep.turn))
            .add(rank.mul(sweep.rank)),
        );
      });
    // Keep the full reach on both passes of the step salute.
    If(variant.notEqual(int(3)), () => {
      run.mulAssign(
        step(2, abs(axis))
          .mul(0.55)
          .mul(step(0, run.mul(wing)))
          .oneMinus(),
      );
    });
    delay.addAssign(fuse.mul(0.044).add(s.x.mul(0.013)));
    const reach = min(span, 33);
    dir.assign(
      vec3(
        run.mul(reach),
        rise.add(fuse.sub(0.5).mul(2.2)),
        reach.mul(fuse.sub(0.5).mul(0.28).add(flip.mul(0.14))),
      ),
    );
    dir.assign(dir.add(s.sub(0.5).mul(vec3(0.32, 0.88, 0.38))).div(radius));
    speed.assign(fuse.mul(0.076).add(0.963));
    gravity.mulAssign(1.32);
    life.mulAssign(fuse.mul(0.24).add(0.86));
    paint.assign(mix(primary, secondary, volley));
    ash.assign(mix(copper, paint, 0.51));
    tip.assign(0.95);
    filament.assign(1.14);
    scatter.assign(0.68);
    glitter.assign(1.37);
  },
  burn({ power, q, lane, u, history }) {
    power.mulAssign(smoothstep(0.045, 0.22, q).mul(0.89));
    If(lane.greaterThan(1.5), () => {
      power.mulAssign(
        mix(
          1,
          step(0.72, u.x).mul(2.45).add(0.17),
          smoothstep(0.18, 0.74, history),
        ),
      );
    });
  },
};
