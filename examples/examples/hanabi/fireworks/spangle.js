import {
  If,
  abs,
  atan,
  cos,
  float,
  int,
  length,
  mix,
  sign,
  sin,
  smoothstep,
  sqrt,
  step,
  uint,
  vec2,
  vec3,
} from "three/tsl";
import { sparkle } from "../engine/shaders/sparkle.js";

// A round guard of long charcoal rays surrounds three changing inner fires.
// The sparks brighten in a moving band; the guard is the last to go out.
export default {
  variants: ["三芯流彩亮片菊", "交襟珠光菊", "簇心宝石菊", "流苏绕芯菊"],
  stars: 1320,
  drag: 1.24,
  gravity: 0.87,
  life: 3.52,
  trail: 1.31,
  shape({
    id,
    speed,
    paint,
    heart,
    secondary,
    primary,
    honey,
    variant,
    dir,
    angle,
    s,
    star,
    h,
    life,
    model,
    fadeStart,
    coolingTail,
    strand,
    filament,
    scatter,
    tip,
    ash,
    copper,
  }) {
    const rim = step(0.56, id);
    const rankS = step(0.071, id).add(step(0.24, id));
    speed.assign(mix(rankS.mul(0.241).add(0.218), 0.976, rim));
    paint.assign(
      mix(mix(heart, secondary, step(0.5, rankS)), primary, step(1.5, rankS)),
    );
    paint.assign(mix(paint, honey, rim));
    If(
      variant
        .equal(int(1))
        .and(id.lessThan(0.56))
        .and(id.greaterThanEqual(0.071)),
      () => {
        const tilt = sign(id.sub(0.315));
        dir.assign(
          vec3(
            cos(angle)
              .mul(0.838)
              .sub(tilt.mul(0.24).mul(sin(angle))),
            tilt.mul(0.545).mul(cos(angle)).add(sin(angle).mul(0.369)),
            sin(angle).mul(0.898),
          ),
        );
        dir.addAssign(s.sub(0.5).mul(0.086));
        speed.assign(0.708);
        paint.assign(mix(primary, secondary, step(0, tilt)));
      },
    );
    If(variant.equal(int(2)).and(id.lessThan(0.56)), () => {
      const bud = float(uint(star).mod(uint(8)))
        .mul(0.785398)
        .add(0.13)
        .toVar();
      dir.assign(
        vec3(cos(bud), sin(bud), sin(bud.mul(3)).mul(0.34))
          .mul(0.51)
          .add(dir.mul(0.197)),
      );
      speed.assign(1);
      paint.assign(mix(heart, primary, step(0, cos(bud.mul(4)))));
    });
    If(
      variant
        .equal(int(3))
        .and(id.greaterThanEqual(0.071))
        .and(id.lessThan(0.56)),
      () => {
        const braid = float(uint(star).mod(uint(9)))
          .mul(0.698132)
          .add(abs(h).mul(0.83));
        dir.assign(
          vec3(
            sqrt(h.mul(h).oneMinus()).mul(vec2(cos(braid), sin(braid))),
            h,
          ).add(s.sub(0.5).mul(0.073)),
        );
        speed.assign(0.694);
        paint.assign(mix(primary, secondary, step(0.5, s.y)));
      },
    );
    speed.mulAssign(s.x.mul(0.026).add(0.987));
    life.assign(model.w.mul(s.z.mul(0.022).add(0.935).add(rim.mul(0.058))));
    fadeStart.assign(0.85);
    coolingTail.assign(rim.mul(0.46).add(0.24).mul(s.y.mul(0.46).add(0.72)));
    strand.mulAssign(mix(0.23, 1.31, rim));
    filament.mulAssign(mix(0.18, 1.04, rim));
    scatter.mulAssign(0.48);
    tip.mulAssign(float(1.18).sub(rim.mul(0.34)));
    ash.assign(mix(paint, copper, rim.mul(0.82)));
  },
  burn(particle) {
    const {
      q,
      s,
      id,
      dir,
      speed,
      variant,
      h,
      secondary,
      heart,
      tint,
      hot,
      power,
      lane,
      size,
    } = particle;
    const glow = sparkle(particle, q.mul(s.z.mul(1.2).add(1.6)).add(id), 0.5);
    const sweep = length(dir).mul(1.16).mul(speed).add(0.53).toVar();
    If(variant.equal(int(1)), () => {
      sweep.assign(
        dir.x
          .mul(0.58)
          .mul(sign(id.sub(0.315)))
          .add(1.18),
      );
    });
    If(variant.equal(int(2)), () => {
      sweep.assign(dir.y.mul(0.71).add(1.12));
    });
    If(variant.equal(int(3)), () => {
      sweep.assign(
        cos(atan(dir.y, dir.x).sub(abs(h).mul(0.83)))
          .mul(0.44)
          .add(0.95)
          .add(abs(h).mul(0.56)),
      );
    });
    const lit = smoothstep(sweep.sub(0.17), sweep.add(0.14), q);
    const late = mix(secondary, heart, step(0.56, id));
    tint.assign(
      mix(
        tint,
        late,
        smoothstep(sweep.sub(0.29), sweep.add(0.26), q).mul(
          hot.mul(0.37).add(0.59),
        ),
      ),
    );
    tint.assign(
      mix(tint, vec3(0.96, 0.98, 1), lit.mul(0.55).mul(glow).mul(hot)),
    );
    power.mulAssign(mix(0.76, glow.mul(2.14).add(0.12), lit));
    If(lane.lessThan(1.5), () => {
      size.mulAssign(lit.mul(0.32).mul(glow).add(1));
    });
  },
};
