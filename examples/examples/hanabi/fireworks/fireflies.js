import { If, exp, float, int, mix, smoothstep, sqrt, step } from "three/tsl";
import { scintillate } from "../engine/shaders/sparkle.js";
// A dark break scatters slow, independently delayed pin lights. Their
// positions keep evolving while dark, including between the short flashes.
export default {
  variants: ["碎银星海", "金粉落雪", "冷焰浮光", "萤潮复明"],
  stars: 1376,
  drag: 1.44,
  gravity: 1.68,
  life: 4.05,
  trail: 0.49,
  shape({
    drag,
    s,
    gravity,
    speed,
    dir,
    paint,
    primary,
    secondary,
    id,
    tip,
    filament,
    ash,
    variant,
    strand,
    honey,
    copper,
    heart,
  }) {
    // The very light sparks brake sooner, then drift farther downwind.
    drag.mulAssign(s.y.mul(0.44).add(0.86));
    gravity.mulAssign(s.y.oneMinus().mul(0.46).add(0.67));
    speed.assign(sqrt(s.x).mul(0.65).add(0.39));
    dir.y.assign(dir.y.mul(0.78).add(0.15));
    paint.assign(mix(primary, secondary, step(0.72, id)));
    tip.mulAssign(1.21);
    filament.mulAssign(0.12);
    ash.assign(paint);
    If(variant.equal(int(1)), () => {
      dir.y.assign(dir.y.mul(0.53).add(0.26));
      strand.mulAssign(2.4);
      gravity.mulAssign(1.28);
      paint.assign(mix(honey, primary, s.z));
      ash.assign(copper);
      filament.mulAssign(2.3);
    })
      .ElseIf(variant.equal(int(2)), () => {
        speed.mulAssign(step(0.47, id).mul(0.41).add(0.57));
        dir.x.mulAssign(1.18);
        dir.y.mulAssign(0.78);
        paint.assign(mix(primary, heart, step(0.47, id)));
        ash.assign(paint);
      })
      .ElseIf(variant.equal(int(3)), () => {
        speed.assign(s.x.mul(0.19).add(0.84));
        dir.y.addAssign(0.1);
      });
  },
  motion({ pos, s, q, coast }) {
    pos.x.addAssign(
      s.y
        .mul(0.09)
        .add(0.05)
        .mul(q.sub(exp(q.mul(-0.71)).oneMinus().div(0.71))),
    );
    pos.z.addAssign(s.x.sub(0.5).mul(0.67).mul(q.add(coast)));
  },
  burn(particle) {
    const { s, q, id, variant, dir, tint, heart, phase, power } = particle;
    const ignite = s.y.mul(0.74).add(0.38).toVar();
    const glow = scintillate(
      particle,
      q.mul(s.z.mul(1.46).add(1.31)).add(id),
      0.45,
    );
    const spark = glow.toVar();
    If(variant.equal(int(1)), () => {
      ignite.assign(id.mul(0.63).add(0.61));
      spark.assign(spark.mul(0.85).add(0.19));
    })
      .ElseIf(variant.equal(int(2)), () => {
        ignite.assign(dir.x.add(1).mul(0.53).add(0.56).add(s.y.mul(0.27)));
        spark.assign(sqrt(glow).mul(0.92).add(0.12));
      })
      .ElseIf(variant.equal(int(3)), () => {
        ignite.assign(s.y.mul(0.32).add(0.39));
        const wave = q.sub(dir.y.mul(0.38)).sub(s.y.mul(0.11));
        spark.mulAssign(
          smoothstep(1.13, 1.34, wave)
            .oneMinus()
            .add(smoothstep(1.82, 2.08, wave)),
        );
        tint.assign(mix(tint, heart, smoothstep(1.54, 1.88, wave)));
      });
    const spentF = smoothstep(0.62, 0.96, phase);
    power.mulAssign(
      float(2.03)
        .sub(spentF.mul(0.46))
        .mul(spark)
        .mul(smoothstep(ignite, ignite.add(0.16), q))
        .add(0.004),
    );
  },
};
