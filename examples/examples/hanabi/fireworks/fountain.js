import {
  If,
  cos,
  float,
  floor,
  int,
  mix,
  sin,
  smoothstep,
  step,
  vec3,
} from "three/tsl";
// Arcing spray. Faster sparks leave a small bright crown above a wider shower.
export default {
  ground: true,
  stars: 970,
  drag: 1.25,
  gravity: 5.64,
  life: 1.71,
  trail: 1.02,
  variants: ["金砂喷泉", "鱼尾双喷", "层叠水冠", "交颈双泉"],
  shape(particle) {
    const {
      s,
      delay,
      spiral,
      speed,
      variant,
      base,
      span,
      noiseKey,
      drag,
      id,
      gravity,
      life,
      dir,
      paint,
      secondary,
      primary,
      ash,
      copper,
      glitter,
      tip,
      filament,
      scatter,
    } = particle;
    const side = step(0.5, s.x).mul(2).sub(1);
    const arc = s.x.add(s.y).sub(1).mul(0.65).toVar();
    delay.assign(spiral.mul(2.06));
    speed.assign(s.z.mul(1.01).add(0.54));
    If(variant.equal(int(1)), () => {
      arc.assign(side.mul(s.y.mul(0.26).add(0.38)));
      speed.mulAssign(1.11);
    })
      .ElseIf(variant.equal(int(2)), () => {
        const tier = floor(s.z.mul(3));
        arc.assign(s.x.sub(0.5).mul(float(2).sub(tier.mul(0.71))));
        speed.assign(tier.mul(0.405).add(0.91).add(s.y.mul(0.087)));
        delay.assign(spiral.mul(1.45).add(tier.mul(0.27)));
      })
      .ElseIf(variant.equal(int(3)), () => {
        base.x.addAssign(side.mul(span).mul(0.174));
        arc.assign(side.negate().mul(s.y.mul(0.25).add(0.235)));
        delay.assign(spiral.mul(1.72).add(step(0, side).mul(0.32)));
      });
    // Changes in the jet affect a short cohort, then the fastest stars
    // clear the plume while cool particles brake near the mouth.
    const fluxF = sin(delay.mul(14.7).add(noiseKey))
      .mul(0.055)
      .add(sin(delay.mul(39.1)).mul(0.029));
    speed.mulAssign(fluxF.add(1));
    drag.mulAssign(id.mul(0.37).add(0.84));
    gravity.mulAssign(s.y.mul(0.22).add(1.15));
    life.mulAssign(s.z.mul(0.52).add(0.66));
    dir.assign(
      vec3(
        sin(arc),
        cos(arc),
        id.sub(0.5).mul(0.48).add(s.y.sub(0.5).mul(0.16)),
      ),
    );
    paint.assign(mix(secondary, primary, step(0.33, s.z)));
    ash.assign(mix(copper, paint, 0.32));
    glitter.assign(1.86);
    tip.assign(0.68);
    filament.assign(0.61);
    scatter.assign(1.18);
  },
  burn({ phase, power, tint, copper }) {
    const coolF = smoothstep(0.37, 0.91, phase);
    power.mulAssign(float(0.83).sub(coolF.mul(0.27)));
    tint.assign(mix(tint, copper, coolF.mul(0.69)));
  },
};
