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
  vec2,
  vec3,
} from "three/tsl";
import { drop } from "../engine/shaders/drop.js";
import {
  colourChange,
  ringFinish,
  scintillate,
} from "../engine/shaders/sparkle.js";

const lemon = colourChange(0.78, 1.34, 0.24);

// Four interpretations of entries 15, 3, 1 and 20 in the 94th Tsuchiura
// competition. Give successive spherical layers 1, 2, ... N shares of stars.
export default {
  variants: [
    "五重芯蓝引柠光",
    "八重芯萤火",
    "四重芯锦冠群声",
    "三重芯锦先红露",
  ],
  stars: 1536,
  drag: 1.44,
  gravity: 0.96,
  life: 3.24,
  trail: 1.01,
  firelight({ variant }, age) {
    if (variant === 0)
      return lemon.light([0.064, 0.067, 1], [1, 0.86, 0.066], age);
  },
  shape(particle) {
    const {
      variant,
      spiral,
      dir,
      angle,
      s,
      speed,
      delay,
      paint,
      heart,
      secondary,
      primary,
      strand,
      filament,
      scatter,
      tip,
      ash,
      life,
      model,
      coolingTail,
      gravity,
      glitter,
      honey,
      copper,
      fadeStart,
    } = particle;
    const layersC = float(6).toVar();
    If(variant.equal(int(1)), () => {
      layersC.assign(3);
    });
    If(variant.equal(int(2)), () => {
      layersC.assign(5);
    });
    If(variant.equal(int(3)), () => {
      layersC.assign(4);
    });
    const bandC = floor(
      sqrt(spiral.mul(layersC).mul(layersC.add(1)).add(0.25)).add(0.5),
    );
    const zC = spiral.mul(layersC).mul(layersC.add(1)).div(bandC).sub(bandC);
    dir.assign(
      normalize(
        vec3(
          sqrt(max(0, zC.mul(zC).oneMinus())).mul(vec2(cos(angle), sin(angle))),
          zC,
        ).add(s.sub(0.5).mul(0.042)),
      ),
    );
    const rimC = step(layersC.sub(0.5), bandC);
    speed.assign(bandC.div(layersC).mul(s.x.mul(0.022).add(0.989)));
    delay.assign(s.z.mul(0.034));
    paint.assign(
      mix(mix(heart, secondary, step(1.5, bandC)), primary, step(2.5, bandC)),
    );
    strand.mulAssign(0.22);
    filament.mulAssign(0.19);
    scatter.mulAssign(0.63);
    const finishC = bandC.div(layersC).mul(0.1).add(2.43);
    tip.mulAssign(1.08);
    If(variant.equal(int(0)), () => {
      paint.assign(vec3(1, 0.79, 0.033));
      If(bandC.equal(2), () => {
        paint.assign(vec3(0.036, 0.27, 1));
      });
      If(bandC.equal(3), () => {
        paint.assign(vec3(1, 0.017, 0.048));
      });
      If(bandC.equal(4), () => {
        paint.assign(vec3(0.08, 1, 0.27));
      });
      If(bandC.equal(5), () => {
        paint.assign(vec3(0.59, 0.052, 1));
      });
      If(rimC.greaterThan(0), () => {
        paint.assign(vec3(0.064, 0.067, 1));
        strand.mulAssign(6.17);
        filament.mulAssign(4.2);
      });
      delay.addAssign(float(6).sub(bandC).mul(0.018));
      ash.assign(paint.mul(0.84));
    })
      .ElseIf(variant.equal(int(1)), () => {
        speed.mulAssign(s.z.mul(0.11).add(0.89));
        strand.mulAssign(0.61);
        delay.addAssign(s.x.mul(0.11));
        life.assign(model.w.mul(s.z.mul(0.17).add(0.86)));
        coolingTail.assign(s.y.mul(0.24).add(0.21));
        gravity.mulAssign(1.39);
        ash.assign(paint.mul(0.64));
        tip.mulAssign(1.21);
      })
      .Else(() => {
        ash.assign(paint.mul(0.68));
        If(rimC.greaterThan(0), () => {
          gravity.mulAssign(1.76);
          strand.mulAssign(7.25);
          filament.mulAssign(6.41);
          glitter.mulAssign(1.31);
          life.assign(model.w.mul(s.z.mul(0.13).add(0.92)));
          paint.assign(mix(honey, vec3(1, 0.81, 0.48), s.y.mul(0.71)));
          ash.assign(mix(copper, honey, 0.47));
        });
      });
    If(
      variant
        .equal(int(0))
        .or(variant.greaterThanEqual(int(2)).and(rimC.lessThan(0.5))),
      () => {
        ringFinish(particle, finishC, 0.58);
      },
    ).Else(() => {
      fadeStart.assign(0.86);
    });
  },
  motion(particle) {
    const { variant, speed, lane, pos, u, coast, q, s } = particle;
    If(
      variant
        .equal(int(2))
        .and(speed.greaterThan(0.9))
        .and(lane.greaterThan(1.5)),
      () => {
        // The fine spray spreads only after leaving a spent gold star.
        pos.addAssign(
          u
            .sub(0.5)
            .mul(3.91)
            .mul(coast)
            .mul(smoothstep(1.54, 2.03, q)),
        );
      },
    );
    If(variant.equal(int(3)).and(speed.greaterThan(0.9)), () => {
      // Individual pearls of red light detach and descend at different rates.
      const dropAge = max(0, q.sub(s.z.mul(0.82).add(1.21)));
      drop(particle, dropAge, 1.47, s.x.mul(1.34).add(1.27), coast);
    });
  },
  burn(particle) {
    const {
      variant,
      speed,
      q,
      delay,
      s,
      tint,
      power,
      lane,
      size,
      id,
      dir,
      history,
      u,
    } = particle;
    If(variant.equal(int(0)).and(speed.greaterThan(0.9)), () => {
      const lemonC = lemon.shader(q.add(delay), s);
      const shineC = smoothstep(1.35, 1.64, q.add(s.y.mul(0.22)));
      tint.assign(mix(tint, vec3(1, 0.86, 0.066), lemonC));
      power.mulAssign(shineC.mul(0.76).add(0.91));
      If(lane.lessThan(1.5), () => {
        size.mulAssign(shineC.mul(0.26).add(1));
      });
    })
      .ElseIf(variant.equal(int(1)), () => {
        const glow = scintillate(
          particle,
          q.mul(s.x.mul(0.56).add(1.04)).add(id),
          0.69,
        );
        power.mulAssign(
          mix(0.53, glow.mul(1.87).add(0.063), smoothstep(0.25, 0.62, q)),
        );
        tint.assign(mix(tint, vec3(1, 0.92, 0.54), glow.mul(0.23)));
      })
      .ElseIf(variant.equal(int(2)).and(speed.greaterThan(0.9)), () => {
        const rippleC = smoothstep(1.07, 1.49, q.sub(dir.y.mul(0.24)));
        const pulseC = cos(
          q
            .mul(7.34)
            .add(dir.y.mul(4.31))
            .add(s.x.mul(1.23))
            .add(q.mul(s.z.sub(0.5))),
        )
          .mul(0.5)
          .add(0.5);
        power.mulAssign(
          mix(0.71, pulseC.mul(1.68).mul(pulseC).add(0.073), rippleC),
        );
        If(lane.greaterThan(1.5), () => {
          const embersC = smoothstep(1.74, 2.14, q).mul(
            smoothstep(0.16, 0.48, history),
          );
          power.mulAssign(mix(1, step(0.84, u.y).mul(5.9).add(0.09), embersC));
          tint.assign(mix(tint, vec3(0.83, 0.91, 1), embersC));
        });
      })
      .ElseIf(variant.equal(int(3)).and(speed.greaterThan(0.9)), () => {
        const dewC = q.sub(s.z.mul(0.82).add(1.21));
        const beadC = smoothstep(-0.045, 0.075, dewC);
        const peakC = beadC.mul(smoothstep(0.12, 0.62, dewC).oneMinus());
        tint.assign(mix(tint, vec3(1, 0.008, 0.024), beadC));
        power.mulAssign(mix(0.78, 0.26, beadC));
        If(lane.lessThan(1.5), () => {
          power.mulAssign(peakC.mul(6.28).add(1));
          size.mulAssign(peakC.mul(0.71).add(1));
        });
      });
  },
};
