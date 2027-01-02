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
  sign,
  sin,
  smoothstep,
  sqrt,
  step,
  uint,
  vec3,
} from "three/tsl";
// Twelve short pulses from the existing ports. Each pulse carries a hot
// core above a wider skirt of slower, short-lived charcoal grains.
export default {
  ground: true,
  stars: 384,
  drag: 1.46,
  gravity: 3.4,
  life: 2.45,
  trail: 0.94,
  variants: ["月白流苏", "双簇金穗", "彩芯金雨", "碎金芦花"],
  shape({
    base,
    span,
    star,
    paint,
    honey,
    heart,
    delay,
    variant,
    primary,
    secondary,
    s,
    noiseKey,
    dir,
    angle,
    speed,
    radius,
    drag,
    life,
    strand,
    ash,
    copper,
    tip,
    filament,
    glitter,
    scatter,
  }) {
    const station = round(base.x.div(span.mul(0.978)).add(2.5)).toVar();
    const axis = station.sub(2.5);
    const pulse = floor(star.div(32));
    const layer = float(uint(pulse).mod(uint(2))).toVar();
    const side = float(uint(station).mod(uint(2)))
      .mul(2)
      .oneMinus()
      .toVar();
    const height = float(31).toVar();
    const width = float(11).toVar();
    const lean = float(0).toVar();
    paint.assign(mix(honey, heart, 0.61));
    delay.assign(station.mul(0.096).add(pulse.mul(0.049)));
    If(variant.equal(int(1)), () => {
      side.assign(layer.mul(2).oneMinus());
      height.assign(layer.mul(15).add(23));
      width.assign(layer.oneMinus().mul(4).add(8));
      delay.assign(
        layer.mul(0.28).add(pulse.mul(0.036)).add(abs(axis).mul(0.13)),
      );
      paint.assign(mix(honey, primary, layer));
    })
      .ElseIf(variant.equal(int(2)), () => {
        side.assign(layer.mul(2).oneMinus());
        height.assign(float(37).sub(pulse.mul(1.3)));
        delay.assign(pulse.mul(0.078));
        paint.assign(
          mix(honey, mix(primary, secondary, layer), step(0.76, s.z)),
        );
      })
      .ElseIf(variant.equal(int(3)), () => {
        side.assign(sign(axis).negate());
        height.assign(float(40).sub(abs(axis).mul(3.5)));
        width.assign(15);
        lean.assign(side.mul(3));
        delay.assign(float(2.5).sub(abs(axis)).mul(0.26).add(pulse.mul(0.043)));
        paint.assign(mix(honey, vec3(1, 0.88, 0.62), s.z.mul(s.z)));
      });
    base.x.subAssign(
      side.mul(span).mul(mix(0.49, 0.28, step(2.5, float(variant)))),
    );
    const fuseP = fract(noiseKey.mul(0.113).add(pulse.mul(0.56984)));
    delay.addAssign(fuseP.mul(0.041).add(s.y.mul(0.035)));
    const rim = sqrt(s.x);
    const liftP = height
      .mul(s.z.mul(0.32).add(0.75).sub(s.x.mul(0.38)).add(fuseP.mul(0.12)))
      .toVar();
    const driftP = width.mul(rim).mul(s.y.mul(0.45).add(0.61)).toVar();
    dir.assign(
      vec3(lean.add(driftP.mul(cos(angle))), liftP, driftP.mul(sin(angle))).div(
        32,
      ),
    );
    speed.assign(float(32).div(radius));
    drag.mulAssign(s.y.mul(0.36).add(0.87));
    life.mulAssign(s.z.mul(0.45).add(0.64));
    strand.mulAssign(s.y.mul(0.72).add(0.55));
    ash.assign(mix(copper, honey, 0.26));
    tip.assign(s.z.mul(0.38).add(0.65));
    filament.assign(s.z.mul(0.22).add(0.53));
    glitter.assign(1.88);
    scatter.assign(1.36);
  },
  burn({ tint, copper, phase, power, s, q }) {
    tint.assign(mix(tint, copper, smoothstep(0.26, 0.91, phase).mul(0.59)));
    power.mulAssign(
      s.z
        .mul(0.46)
        .add(0.46)
        .mul(smoothstep(0, 0.09, q)),
    );
  },
};
