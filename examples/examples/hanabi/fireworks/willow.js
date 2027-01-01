import { streamerBurn, streamerFlight } from "../engine/shaders/streamer.js";
// Long, sagging gold trails with delayed spark showers at the tips.
export default {
  variants: ["垂柳", "柳帘", "双层柳", "风中柳"],
  stars: 64,
  drag: 0.64,
  gravity: 2.94,
  life: 4.95,
  trail: 3.35,
  firelight({ pattern, inks }, age) {
    const glow = Math.min(1, age / pattern.life);
    const tips = Math.max(0, glow - 0.62);
    return {
      ink: [1, 0.84 - 0.27 * glow, 0.6 - 0.36 * glow].map(
        (c, i) => c + tips * (inks[1][i] - c),
      ),
    };
  },
  shape: `
    // A downward lobe travels through the core while the upper stars
    // slow into a rounded arch. Keep the wide equatorial branches.
    dir.y = -0.131+0.81*dir.y;
    life = model.w*(0.76+0.35*s.z+0.048*dir.y);
    fadeStart = 0.82;
    speed *= 0.74+0.29*sqrt(s.z);
    delay += 0.058*s.x*s.x;
    drag *= 0.81+0.34*s.x;
    paint = mix(honey,vec3f(1.,0.81,0.43),0.28+0.51*s.y);
    ash = mix(copper,honey,0.2*s.z);
    glitter = 1.56; scatter *= 0.225; filament *= 1.23;
    if (variant==1) {
      // Fan the tips over a rounded arch so the opening has depth before
      // it settles into long parallel strands.
      var arch: f32 = sqrt(max(0.,1.-h*h));
      dir = vec3f(h*(0.91+0.12*s.x),0.13+0.68*arch+0.26*(s.z-0.5),
                  (0.22+0.36*arch)*cos(angle));
      speed = 0.83+0.22*s.y; gravity *= 0.93;
      delay += 0.39*(1.+h)+0.15*s.z;
      filament *= 0.8;
    }
    if (variant==2) {
      var tier: f32 = step(0.46,id);
      speed *= 0.59+0.48*tier; delay += 0.69*(1.-tier);
      dir.y += 0.63*(1.-tier); gravity *= 0.73+0.36*tier;
    }
    if (variant==3) { dir.x *= 0.74; dir.y += 0.19; }
  `,
  motion: `
    ${streamerFlight}
    pos.x += (0.54*dir.y+0.27*dir.z)*advect;
    if (variant==3) { pos.x += advect*(1.94+0.48*s.x); pos.z -= 0.74*advect; }
  `,
  burn: `
    ${streamerBurn}
    power *= 1.-0.31*smoothstep(0.49,1.,phase);
    tint = mix(tint,secondary,hot*smoothstep(0.64,0.81,phase));
  `,
};
