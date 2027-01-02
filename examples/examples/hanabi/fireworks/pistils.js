import {
  If,
  cos,
  exp,
  floor,
  fract,
  int,
  max,
  mix,
  sin,
  smoothstep,
  sqrt,
  step,
  vec2,
  vec3,
} from "three/tsl";
import { sparkle } from "../engine/shaders/sparkle.js";

// Core structures in the Naniwa Yodogawa festival's fireworks dictionary.
// https://www.yodohanabi.com/dictionary.html
export default {
  variants: ["雌雄芯", "大叶入", "万华镜芯", "星屑芯银波二变"],
  stars: 1120,
  drag: 1.41,
  gravity: 1.04,
  life: 2.83,
  trail: 0.96,
  shape({
    speed,
    s,
    life,
    model,
    fadeStart,
    ash,
    primary,
    copper,
    variant,
    id,
    drag,
    gravity,
    tip,
    strand,
    filament,
    paint,
    heart,
    honey,
    secondary,
    glitter,
    star,
    noiseKey,
    dir,
    delay,
    angle,
    scatter,
  }) {
    speed.assign(s.y.mul(0.055).add(0.971));
    life.assign(model.w.mul(s.z.mul(0.035).add(0.962)));
    fadeStart.assign(0.85);
    ash.assign(mix(primary, copper, 0.39));
    If(variant.equal(int(0)), () => {
      // 雌雄芯. A few substantial, slowly braking stars reach through
      // the much finer points of the pistil, inside its pale outer guard.
      If(id.lessThan(0.039), () => {
        drag.mulAssign(0.77);
        speed.assign(s.x.mul(0.105).add(0.59));
        gravity.mulAssign(1.43);
        tip.mulAssign(2.63);
        strand.mulAssign(1.53);
        filament.mulAssign(2.32);
        paint.assign(heart);
        ash.assign(honey);
      })
        .ElseIf(id.lessThan(0.39), () => {
          speed.assign(s.x.mul(0.027).add(0.439));
          drag.mulAssign(1.18);
          tip.mulAssign(0.99);
          strand.mulAssign(0.49);
          paint.assign(secondary);
          ash.assign(paint.mul(0.83));
          life.mulAssign(0.84);
        })
        .Else(() => {
          filament.mulAssign(0.42);
          strand.mulAssign(0.67);
          tip.mulAssign(0.86);
        });
    })
      .ElseIf(variant.equal(int(1)), () => {
        // 大葉入. Broad, bright comets catch the fine outer shell at
        // full spread, then pull ahead as the finer stars begin to fade.
        If(id.lessThan(0.049), () => {
          drag.assign(1.12);
          speed.assign(s.x.mul(0.034).add(1.014));
          gravity.mulAssign(1.5);
          tip.mulAssign(2.82);
          strand.mulAssign(1.82);
          filament.mulAssign(2.46);
          glitter.mulAssign(1.35);
          paint.assign(heart);
          ash.assign(mix(heart, honey, 0.56));
        }).Else(() => {
          speed.mulAssign(s.z.mul(0.025).add(0.978));
          drag.mulAssign(1.08);
          strand.mulAssign(0.39);
          filament.mulAssign(0.28);
          ash.assign(primary);
          life.mulAssign(0.855);
        });
      })
      .ElseIf(variant.equal(int(2)), () => {
        // 万華鏡芯. Fourteen packets of thirty-five stars travel as units
        // before uncurling into small spheres around their moving centres.
        If(star.lessThan(490), () => {
          const packetP = floor(star.div(35));
          const heightP = packetP.add(0.5).div(7).oneMinus();
          const rimP = sqrt(max(0, heightP.mul(heightP).oneMinus()));
          const bearingP = packetP.mul(2.399963).add(noiseKey.mul(0.047));
          dir.assign(
            vec3(cos(bearingP).mul(rimP), heightP, sin(bearingP).mul(rimP)),
          );
          s.x.assign(fract(packetP.mul(0.75488)));
          s.z.assign(fract(packetP.mul(0.56984)));
          speed.assign(sin(packetP.mul(5.1)).mul(0.047).add(0.525));
          delay.assign(fract(packetP.mul(0.48)).mul(0.011));
          paint.assign(mix(secondary, heart, step(0, cos(packetP.mul(3.77)))));
          ash.assign(paint.mul(0.83));
          tip.mulAssign(1.23);
          strand.mulAssign(0.37);
          filament.mulAssign(0.36);
        }).Else(() => {
          // The moving clusters use the first 490 slots, so redistribute
          // the outer 630 over their own sphere.
          const poleP = star.sub(489.5).div(315).sub(1);
          dir.assign(
            vec3(
              vec2(cos(angle), sin(angle)).mul(
                sqrt(poleP.mul(poleP).oneMinus()),
              ),
              poleP,
            ),
          );
          strand.mulAssign(0.88);
          filament.mulAssign(0.63);
          ash.assign(mix(honey, primary, 0.52));
        });
      })
      .Else(() => {
        // キラ芯. Fine stardust at several depths seen through silver
        // streamers which change body colour twice (銀波・二化).
        If(id.lessThan(0.59), () => {
          speed.assign(sqrt(s.x).mul(0.47).add(0.13));
          drag.mulAssign(1.12);
          gravity.mulAssign(0.76);
          tip.mulAssign(1.18);
          strand.mulAssign(0.21);
          filament.mulAssign(0.22);
          paint.assign(mix(heart, vec3(1, 0.87, 0.61), s.y));
          ash.assign(honey);
        }).Else(() => {
          strand.mulAssign(1.24);
          filament.mulAssign(1.18);
          scatter.mulAssign(0.59);
          tip.mulAssign(1.13);
        });
      });
  },
  motion({
    variant,
    star,
    q,
    angle,
    pos,
    radius,
    id,
    coast,
    s,
    paint,
    primary,
    secondary,
    ash,
  }) {
    If(variant.equal(int(2)).and(star.lessThan(490)), () => {
      const groupP = floor(star.div(35));
      const splitP = max(0, q.sub(0.716).sub(sin(groupP.mul(3.56)).mul(0.18)));
      const localP = star.sub(groupP.mul(35));
      const zP = localP.add(0.5).div(17.5).sub(1);
      const xyP = sqrt(max(0, zP.mul(zP).oneMinus()));
      const subDirP = vec3(vec2(cos(angle), sin(angle)).mul(xyP), zP).toVar();
      const brakeP = exp(splitP.mul(-2.21));
      pos.addAssign(
        radius
          .mul(id.mul(0.065).add(0.1))
          .mul(subDirP)
          .mul(
            brakeP.oneMinus().add(
              brakeP
                .mul(2.21)
                .mul(coast)
                .mul(smoothstep(0, 0.08, splitP)),
            ),
          ),
      );
    });
    If(variant.equal(int(3)).and(id.greaterThanEqual(0.59)), () => {
      const tP = q.add(s.z.sub(0.5).mul(0.117));
      const silverP = vec3(0.83, 0.92, 1);
      paint.assign(
        mix(
          mix(silverP, primary, smoothstep(0.4, 0.87, tP)),
          secondary,
          smoothstep(1.13, 1.65, tP),
        ),
      );
      ash.assign(mix(silverP, paint, 0.85));
    });
  },
  burn(particle) {
    const { variant, id, power, q, tint, secondary, s, star } = particle;
    If(variant.equal(int(0)).and(id.greaterThanEqual(0.39)), () => {
      power.mulAssign(0.79);
    })
      .ElseIf(variant.equal(int(1)), () => {
        If(id.lessThan(0.049), () => {
          power.mulAssign(smoothstep(0.18, 1.15, q).mul(0.73).add(0.51));
        }).Else(() => {
          power.mulAssign(smoothstep(0.21, 0.53, q).mul(0.61).add(0.18));
          tint.assign(
            mix(
              tint,
              secondary,
              smoothstep(0.75, 1.27, q.sub(s.z.sub(0.5).mul(0.2))),
            ),
          );
        });
      })
      .ElseIf(variant.equal(int(2)).and(star.lessThan(490)), () => {
        const triggerP = sin(floor(star.div(35)).mul(3.56))
          .mul(0.18)
          .add(0.716);
        power.mulAssign(smoothstep(triggerP, triggerP.add(0.127), q).mul(1.13));
      })
      .ElseIf(variant.equal(int(3)).and(id.lessThan(0.59)), () => {
        const glow = sparkle(
          particle,
          q.mul(s.z.mul(1.27).add(1.74)).add(id),
          0.51,
        );
        power.mulAssign(
          glow
            .mul(1.79)
            .add(0.087)
            .mul(smoothstep(0.28, 0.59, q)),
        );
      });
  },
};
