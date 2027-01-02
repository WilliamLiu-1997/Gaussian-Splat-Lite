import { If, fract, int, mix, smoothstep, step } from "three/tsl";
// Delayed blooms. In two variants the stars fly unseen before they ignite.
export default {
  variants: ["三叠涟漪", "上弦逐光", "螺旋次第开", "消隐再花"],
  stars: 720,
  drag: 1.26,
  gravity: 1.02,
  life: 2.82,
  trail: 0.69,
  shape({
    speed,
    s,
    variant,
    id,
    paint,
    primary,
    secondary,
    heart,
    dir,
    angle,
    life,
    model,
    fadeStart,
    ash,
    tip,
    filament,
  }) {
    speed.assign(s.x.mul(0.046).add(0.977));
    If(variant.equal(int(0)), () => {
      const layerJ = step(0.53, id).add(step(0.84, id));
      speed.mulAssign(layerJ.mul(0.296).oneMinus());
      paint.assign(
        mix(
          mix(primary, secondary, step(0.5, layerJ)),
          heart,
          step(1.5, layerJ),
        ),
      );
    });
    If(variant.equal(int(1)), () => {
      paint.assign(mix(primary, secondary, dir.y.mul(0.5).add(0.5)));
    });
    If(variant.equal(int(2)), () => {
      const turnJ = fract(angle.mul(0.159155).add(dir.z.mul(0.07)));
      paint.assign(mix(primary, secondary, turnJ));
    });
    If(variant.equal(int(3)), () => {
      speed.mulAssign(s.x.mul(0.22).add(0.86));
    });
    life.assign(model.w.add(s.z.sub(0.5).mul(0.067)));
    fadeStart.assign(0.85);
    ash.assign(paint.mul(0.78));
    tip.mulAssign(1.24);
    filament.mulAssign(0.61);
  },
  burn({ variant, power, q, id, angle, dir, tint, heart, s, secondary }) {
    If(variant.equal(int(0)), () => {
      power.mulAssign(
        smoothstep(
          0,
          0.09,
          q.sub(step(0.53, id).add(step(0.84, id)).mul(0.42)),
        ),
      );
    });
    If(variant.equal(int(2)), () => {
      power.mulAssign(
        smoothstep(
          0,
          0.095,
          q.sub(fract(angle.mul(0.159155).add(dir.z.mul(0.07))).mul(1.39)),
        ),
      );
    });
    If(variant.equal(int(1)), () => {
      const waveJ = q.sub(dir.y.add(1).mul(0.73));
      power.mulAssign(smoothstep(0, 0.09, waveJ));
      tint.assign(mix(heart, tint, smoothstep(0.01, 0.39, waveJ)));
    });
    If(variant.equal(int(3)), () => {
      const returnJ = smoothstep(1.08, 1.19, q.add(s.x.mul(0.13)));
      power.mulAssign(
        smoothstep(0.38, 0.79, q.add(s.z.sub(0.5).mul(0.14)))
          .oneMinus()
          .add(returnJ),
      );
      // Finish the change during the dark interval before the new flash.
      tint.assign(
        mix(
          tint,
          mix(secondary, heart, step(0.68, s.z)),
          smoothstep(0.82, 1.075, q.add(s.x.mul(0.13))),
        ),
      );
    });
  },
};
