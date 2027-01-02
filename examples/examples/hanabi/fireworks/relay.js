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
  min,
  mix,
  round,
  sign,
  sin,
  smoothstep,
  uint,
  vec3,
} from "three/tsl";
// Thirty-six pockets share a rolling cue. A single dim trace divides
// into two or more branches as the wave of ignition passes each station.
export default {
  ground: true,
  stars: 144,
  drag: 1.13,
  gravity: 3.55,
  life: 1.92,
  trail: 0.84,
  variants: ["燕翅接力", "追风蒲公英", "双向麦浪", "折线银冠"],
  shape({
    base,
    span,
    star,
    delay,
    variant,
    noiseKey,
    dir,
    life,
    id,
    speed,
    radius,
    tip,
    filament,
    scatter,
    paint,
    primary,
    secondary,
    ash,
    copper,
  }) {
    const axis = round(base.x.div(span.mul(0.978)).add(2.5))
      .sub(2.5)
      .toVar();
    const pocket = floor(star.div(24));
    const along = axis.add(pocket.sub(2.5).div(6));
    const odd = float(uint(pocket).mod(uint(2))).toVar();
    const rise = float(34).sub(abs(along).mul(2.7)).toVar();
    const lean = float(0).toVar();
    delay.assign(float(3).sub(abs(along)).mul(0.49));
    If(variant.equal(int(1)), () => {
      rise.assign(odd.mul(10).add(23));
      lean.assign(4.4);
      delay.assign(along.add(3).mul(0.26));
    })
      .ElseIf(variant.equal(int(2)), () => {
        lean.assign(odd.mul(2).oneMinus().mul(6));
        rise.assign(27);
        delay.assign(along.mul(sign(lean)).add(3).mul(0.255));
      })
      .ElseIf(variant.equal(int(3)), () => {
        rise.assign(abs(pocket.sub(2.5)).mul(13).div(2.5).add(23));
        delay.assign(
          abs(along)
            .mul(0.42)
            .add(abs(pocket.sub(2.5)).mul(0.083)),
        );
      });
    base.x.assign(along.mul(span));
    const fuseR = fract(noiseKey.mul(0.07).add(pocket.mul(0.754878)));
    delay.addAssign(fuseR.mul(0.061));
    dir.assign(
      vec3(
        lean.mul(min(1, span.div(25))),
        rise.add(fuseR.sub(0.5).mul(2.15)),
        fuseR.sub(0.5).mul(4.2),
      ).div(30),
    );
    life.mulAssign(id.mul(0.24).add(0.84));
    speed.assign(float(30).div(radius));
    tip.assign(0.84);
    filament.assign(0.82);
    scatter.assign(0.65);
    paint.assign(mix(primary, secondary, odd));
    ash.assign(mix(copper, paint, 0.49));
  },
  motion({ q, dir, star, s, variant, id, span, pos, coast }) {
    const ageB = max(0, q.sub(dir.z.mul(0.029).mul(30).add(0.63)));
    const impulse = exp(ageB.mul(-2.64));
    const az = star.mul(2.39996);
    const spray = vec3(
      sign(s.x.sub(0.5)).mul(4.1),
      3.3,
      cos(az).mul(1.3),
    ).toVar();
    If(variant.equal(int(1)), () => {
      spray.assign(
        vec3(cos(az).mul(4.2), sin(az).mul(4.2), id.sub(0.5).mul(3.4)),
      );
    });
    If(variant.equal(int(2)), () => {
      spray.assign(
        vec3(sign(dir.x).mul(6.8), s.z.mul(7).sub(4), sin(az).mul(2.1)),
      );
    });
    If(variant.equal(int(3)), () => {
      spray.assign(vec3(cos(az).mul(3.2), s.y.mul(-5), sin(az).mul(3.1)));
    });
    spray.x.mulAssign(min(1, span.div(26)));
    pos.addAssign(
      spray
        .mul(
          impulse.oneMinus().add(
            impulse
              .mul(2.64)
              .mul(coast)
              .mul(smoothstep(0, 0.06, ageB)),
          ),
        )
        .mul(id.mul(0.35).add(0.74)),
    );
  },
  burn({ power, q, dir }) {
    power.mulAssign(
      smoothstep(0.04, 0.29, q).mul(
        mix(0.088, 0.79, smoothstep(0.61, 0.75, q.sub(dir.z.mul(0.87)))),
      ),
    );
  },
};
