import {
  If,
  cos,
  float,
  floor,
  int,
  max,
  mix,
  normalize,
  sin,
  smoothstep,
  sqrt,
  step,
  uint,
  vec2,
  vec3,
} from "three/tsl";
import {
  colourChange,
  ringFinish,
  scintillate,
  sparkle,
} from "../engine/shaders/sparkle.js";

const greenTip = colourChange(0.69, 1.15, 0.16);
const silverTip = colourChange(1.4, 1.9, 0.19);

// Three through six shells. Give the outer bands proportionally more stars.
export default {
  variants: ["八重芯珠菊", "三重芯交替闪", "四重芯追光", "五重芯绿梢银点灭"],
  stars: 1016,
  drag: 1.43,
  gravity: 0.81,
  life: 2.96,
  trail: 0.53,
  firelight({ variant }, t) {
    if (variant !== 3) return;
    const green = [0.028, 1, 0.22];
    return t < 1.3
      ? greenTip.light([1, 0.62, 0.18], green, t)
      : silverTip.light(green, [0.84, 0.92, 1], t);
  },
  shape(particle) {
    const {
      variant,
      spiral,
      dir,
      angle,
      s,
      paint,
      primary,
      secondary,
      heart,
      speed,
      ash,
      scatter,
      filament,
      tip,
      strand,
      delay,
      model,
      life,
      copper,
      fadeStart,
    } = particle;
    const countR = float(variant).add(3).toVar();
    const band = floor(
      sqrt(spiral.mul(countR).mul(countR.add(1)).add(0.25)).sub(0.5),
    );
    const zR = spiral
      .mul(countR)
      .mul(countR.add(1))
      .sub(band.mul(band.add(1)))
      .div(band.add(1))
      .sub(1);
    dir.assign(
      normalize(
        vec3(
          sqrt(max(0, zR.mul(zR).oneMinus())).mul(vec2(cos(angle), sin(angle))),
          zR,
        ).add(s.sub(0.5).mul(0.036)),
      ),
    );
    const level = band.add(1).div(countR);
    const ink = float(uint(band).mod(uint(3))).toVar();
    paint.assign(
      mix(mix(primary, secondary, step(0.5, ink)), heart, step(1.5, ink)),
    );
    speed.assign(level.mul(s.x.mul(0.016).add(0.992)));
    ash.assign(paint.mul(0.65));
    scatter.mulAssign(0.55);
    filament.mulAssign(0.4);
    tip.mulAssign(1.09);
    If(variant.equal(int(0)), () => {
      strand.mulAssign(level.mul(2.13));
      filament.mulAssign(level.mul(1.78).add(0.42));
    });
    If(variant.equal(int(1)), () => {
      delay.addAssign(float(uint(band).mod(uint(2))).mul(0.17));
    });
    If(variant.equal(int(2)), () => {
      delay.addAssign(level.oneMinus().mul(0.75));
    });
    const finishR = model.w.toVar();
    If(variant.equal(int(2)), () => {
      finishR.subAssign(level.mul(0.29));
    });
    If(variant.notEqual(int(3)), () => {
      ringFinish(particle, finishR, 0.59);
    });
    If(variant.equal(int(3)), () => {
      // Five pistils and a common envelope. Let the outer stars clear
      // the centre before the innermost ones catch, keeping the ratios
      // of the expanding shells stable even in the first half second.
      delay.assign(s.z.mul(0.015).add(level.oneMinus().mul(0.052)));
      speed.assign(level.mul(s.x.mul(0.006).add(0.997)));
      paint.assign(vec3(1, 0.7, 0.16));
      If(band.equal(1), () => {
        paint.assign(vec3(0.022, 0.22, 1));
      });
      If(band.equal(2), () => {
        paint.assign(vec3(1, 0.034, 0.085));
      });
      If(band.equal(3), () => {
        paint.assign(vec3(0.06, 0.97, 0.58));
      });
      If(band.equal(4), () => {
        paint.assign(vec3(0.24, 0.095, 1));
      });
      If(band.equal(5), () => {
        paint.assign(vec3(1, 0.62, 0.18));
      });
      ash.assign(paint.mul(0.71));
      strand.mulAssign(0.44);
      filament.mulAssign(0.31);
      tip.mulAssign(0.96);
      // Let the inner layers dim in sequence. The final layer burns longer.
      If(band.lessThan(5), () => {
        ringFinish(particle, band.mul(0.118).add(1.6), 0.46);
      });
      If(band.equal(5), () => {
        life.assign(model.w.sub(0.07).add(s.z.mul(0.092)));
        strand.assign(0.49);
        filament.assign(0.74);
        ash.assign(copper);
        fadeStart.assign(0.87);
      });
    });
  },
  burn(particle) {
    const { variant, q, s, speed, power, delay, tint, id, lane, size } =
      particle;
    If(variant.equal(int(1)), () => {
      const glow = sparkle(
        particle,
        q
          .mul(s.x.mul(0.16).add(1.53))
          .add(floor(speed.mul(4).add(0.5)).mul(0.5))
          .add(s.z.mul(0.11)),
        0.69,
      );
      power.mulAssign(glow.mul(1.06).add(0.17));
    });
    If(variant.equal(int(3)).and(speed.greaterThan(0.91)), () => {
      // The colour belongs to the star at the time of emission. A green
      // tip can still have warm sparks behind it. Only the rim strobes.
      const localR = q.add(delay).add(s.y.sub(0.5).mul(0.024));
      const greenR = smoothstep(0.86, 0.975, localR);
      const silverR = smoothstep(1.55, 1.75, localR);
      tint.assign(mix(tint, vec3(0.028, 1, 0.22), greenTip.shader(localR, s)));
      tint.assign(mix(tint, vec3(0.84, 0.92, 1), silverTip.shader(localR, s)));
      const glow = scintillate(
        particle,
        q
          .sub(1.64)
          .mul(s.y.mul(1.38).add(2.02))
          .add(id.mul(0.58))
          .add(s.z.mul(0.14)),
        0.46,
      );
      power.mulAssign(mix(1, glow.mul(2.04).add(0.046), silverR));
      If(lane.greaterThan(1.5), () => {
        power.mulAssign(greenR.mul(0.91).oneMinus());
      }).Else(() => {
        size.mulAssign(silverR.mul(0.19).mul(glow).add(1));
      });
    });
  },
};
