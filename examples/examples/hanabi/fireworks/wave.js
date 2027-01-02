import {
  If,
  abs,
  cos,
  float,
  floor,
  fract,
  int,
  mix,
  round,
  sin,
  smoothstep,
  uint,
  vec3,
} from "three/tsl";
// A series of upright launches, with both height and ignition following the wave.
export default {
  ground: true,
  stars: 240,
  drag: 0.88,
  gravity: 2.34,
  life: 1.85,
  trail: 1.02,
  variants: ["长波接力", "双向潮汐", "鱼鳞叠浪", "错层涌泉"],
  shape({
    base,
    span,
    star,
    delay,
    variant,
    noiseKey,
    dir,
    s,
    speed,
    gravity,
    life,
    paint,
    secondary,
    primary,
    ash,
    copper,
    tip,
    filament,
  }) {
    const axis = round(base.x.div(span.mul(0.978)).add(2.5))
      .sub(2.5)
      .toVar();
    const slot = floor(star.div(10)).add(0.5).div(24);
    const along = axis.add(slot).sub(0.5);
    const side = float(uint(star.div(10)).mod(uint(2))).toVar();
    const slope = float(0).toVar();
    const wave = sin(along.mul(Math.PI)).toVar();
    delay.assign(along.add(3).mul(0.305));
    If(variant.equal(int(1)), () => {
      wave.assign(cos(abs(along).mul(5.235988)));
      delay.assign(float(3).sub(abs(along)).mul(0.65));
      slope.assign(along.negate().mul(0.053));
    })
      .ElseIf(variant.equal(int(2)), () => {
        wave.assign(abs(slot.sub(0.5)).mul(4).oneMinus());
        slope.assign(slot.sub(0.5).mul(0.63));
        delay.assign(slot.mul(0.81).add(abs(axis).mul(0.33)));
      })
      .ElseIf(variant.equal(int(3)), () => {
        wave.assign(cos(along.mul(4.18879)).mul(side.mul(2).sub(1)));
        slope.assign(side.sub(0.5).mul(0.26));
        delay.assign(wave.mul(0.53).add(0.56).add(side.mul(0.73)));
      });
    base.x.assign(along.mul(span));
    // Slightly different launch velocities break up the evenly lit crest.
    const fuseW = fract(
      noiseKey.mul(0.057).add(floor(star.div(10)).mul(0.754878)),
    );
    dir.assign(
      vec3(
        slope.add(s.z.sub(0.5).mul(0.042)),
        1,
        fuseW.sub(0.5).mul(0.128).add(s.x.sub(0.5).mul(0.061)),
      ),
    );
    speed.assign(
      wave
        .mul(0.47)
        .add(1.29)
        .add(s.y.mul(0.16))
        .add(fuseW.sub(0.5).mul(0.115)),
    );
    delay.addAssign(s.x.mul(0.029).add(fuseW.mul(0.041)));
    gravity.mulAssign(1.29);
    life.mulAssign(fuseW.mul(0.26).add(0.83));
    paint.assign(mix(secondary, primary, smoothstep(-0.35, 0.35, wave)));
    ash.assign(mix(copper, paint, 0.48));
    tip.assign(0.8);
    filament.assign(0.64);
  },
};
