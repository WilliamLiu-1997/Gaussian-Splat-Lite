import { sparkle } from "../engine/shaders/sparkle.js";
import { streamerBurn, streamerFlight } from "../engine/shaders/streamer.js";
// Thin silver branches. Older detached embers fall more slowly, tracing the crown.
export default {
  variants: ["银瀑长垂", "二重枝垂", "斜风细柳", "枝垂萤雨"],
  stars: 98,
  drag: 0.68,
  gravity: 3.01,
  life: 4.84,
  trail: 3.37,
  firelight({ pattern, inks }, age) {
    const tips = Math.max(0, Math.min(1, age / pattern.life) - 0.55);
    return {
      ink: [0.93, 0.95, 1].map(
        (c, i) => 0.82 * c + 0.18 * inks[0][i] + tips * (inks[1][i] - c),
      ),
    };
  },
  shape: `
    dir.y = 0.004+0.79*dir.y;
    life = model.w*(0.73+0.37*s.y+0.035*dir.y);
    fadeStart = 0.79;
    if (variant==3) { coolingTail = 0.42+0.46*s.y; }
    drag *= 1.01+0.17*s.z;
    speed *= 0.75+0.28*sqrt(s.x);
    if (variant==1 && id<0.43) {
      speed *= 0.59; delay += 0.45;
      gravity *= 1.29;
    }
    if (variant==2) { dir.x -= 0.14*(dir.y-0.34); }
    if (variant==3) { dir.y -= 0.14; scatter *= 1.41; }
    paint = mix(vec3f(0.92,0.95,1.),primary,0.32+0.41*s.y);
    ash = mix(paint,honey,0.11);
    scatter *= 0.28;
    filament *= 1.11;
    tip *= 0.84;
    glitter *= 1.36;
  `,
  motion: `
    ${streamerFlight}
    pos.x += advect*(0.37*dir.y+0.29*dir.z);
    if (variant==2) { pos.x += (1.82+0.64*dir.y)*advect; }
    if (variant==3) {
      pos += ((s-0.5)*1.23+(u-0.5)*smoothstep(0.,0.42,dt))*smoothstep(1.74,2.83,q);
    }
  `,
  burn: `
    ${streamerBurn}
    tint = mix(tint,secondary,hot*smoothstep(0.57,0.78,phase));
    if (variant==3) {
      ${sparkle("q*(1.67+1.16*s.x)+id+0.08*history", 0.49)}
      power *= mix(1.,0.062+2.17*glow,smoothstep(1.49,2.39,q));
    }
  `,
};
