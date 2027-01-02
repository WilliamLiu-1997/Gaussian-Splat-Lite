import {
  If,
  cos,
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
// Two complete spherical layers. An oblique colour change travels over
// the blue-white edge just as the small red core opens. No light trails.
export default {
  sideOnly: true,
  variants: ["冰蓝绯芯"],
  stars: 568,
  drag: 1.55,
  gravity: 0.99,
  life: 2.61,
  trail: 0.27,
  shape({
    star,
    dir,
    angle,
    s,
    speed,
    delay,
    life,
    model,
    fadeStart,
    filament,
    tip,
  }) {
    const insideF = step(408, star);
    const zF = mix(
      star.add(0.5).div(204),
      star.sub(407.5).div(80),
      insideF,
    ).sub(1);
    dir.assign(
      normalize(
        vec3(
          vec2(cos(angle), sin(angle)).mul(sqrt(max(0, zF.mul(zF).oneMinus()))),
          zF,
        ).add(s.sub(0.5).mul(0.043)),
      ),
    );
    speed.assign(
      mix(s.x.mul(0.047).add(0.925), s.x.mul(0.078).add(0.438), insideF),
    );
    delay.assign(s.z.mul(0.036).add(insideF.mul(s.y.mul(0.058).add(0.24))));
    life.assign(model.w.sub(delay).add(s.x.sub(0.5).mul(0.077)));
    fadeStart.assign(0.84);
    filament.assign(0);
    tip.assign(insideF.mul(0.16).add(1.43));
  },
  burn({ star, q, dir, id, tint, primary, heart, power, secondary, s }) {
    If(star.lessThan(408), () => {
      const waveF = q
        .sub(
          dir.y.mul(0.73).sub(dir.x.mul(0.66)).add(dir.z.mul(0.18)).mul(0.44),
        )
        .sub(id.mul(0.09));
      tint.assign(mix(primary, heart, smoothstep(0.84, 1.17, waveF)));
      power.mulAssign(smoothstep(0.83, 1.1, waveF).mul(0.31).add(0.99));
    }).Else(() => {
      tint.assign(
        mix(
          secondary,
          vec3(1, 0.24, 0.055),
          smoothstep(1.13, 1.65, q).mul(s.y),
        ),
      );
      power.mulAssign(smoothstep(0, 0.064, q).mul(1.19));
    });
  },
};
