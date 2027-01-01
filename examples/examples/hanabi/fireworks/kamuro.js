import { sparkle } from "../engine/shaders/sparkle.js";
// Gold charcoal threads travel in sheaves. The coloured cores only show
// through as the crown hangs, so the old grains stay gold above the tips.
export default {
  variants: ["彩先冠菊", "双重垂冠", "染分追冠", "银闪雨冠"],
  stars: 402,
  drag: 1.07,
  gravity: 1.66,
  life: 4.65,
  trail: 3.18,
  shape: `
    // Six threads share a bearing, a burn rate and most of their wind.
    var sheaf: f32 = floor(star/6.);
    var bearing: f32 = sheaf*2.399963+noiseKey;
    var height: f32 = 1.-(sheaf+0.5)/33.5;
    var ringR: f32 = sqrt(1.-height*height);
    var axis: vec3f = vec3f(ringR*cos(bearing),height,ringR*sin(bearing));
    dir = normalize(axis+(s-0.5)*(0.032+0.048*id));
    s.x = mix(fract(0.754878*sheaf+0.037*noiseKey),s.x,0.24);
    s.z = mix(fract(0.56984*sheaf+0.081*noiseKey),s.z,0.17);
    speed = 0.858+0.121*s.x+0.079*s.y;
    drag *= 0.91+0.13*s.z;
    if (variant==1 && u32(sheaf)%3u==0u) {
      speed *= 0.61;
      gravity *= 0.76;
      strand *= 0.74;
    }
    if (variant==2) {
      dir.y += 0.16*abs(dir.x);
      speed *= 0.86+0.19*abs(dir.x);
    }
    if (variant==3) {
      dir.y = 0.45+0.55*dir.y;
      gravity *= 1.23;
    }
    life = model.w*(0.805+0.27*s.z+0.063*height);
    fadeStart = 0.804;
    if (variant==3) { coolingTail = 0.42+0.46*s.y; }
    paint = mix(honey,vec3f(1.,0.81,0.42),0.45*s.y);
    ash = mix(copper,honey,0.26+0.31*s.x);
    scatter *= 0.52;
    filament *= 0.68+0.64*id;
    glitter *= 1.27;
    tip *= 0.86;
  `,
  motion: `
    var reveal: f32 = 0.62+0.085*(s.x-0.5);
    var coreInk: vec3f = secondary;
    if (variant==1 && speed<0.7) {
      reveal -= 0.26;
      coreInk = heart;
    }
    if (variant==2) {
      reveal += 0.134*dir.x;
      coreInk = mix(primary,secondary,step(0.,dir.x+0.26*dir.z));
    }
    if (variant==3) {
      reveal -= 0.11;
      coreInk = vec3f(0.85,0.93,1.);
    }
    paint = mix(paint,coreInk,smoothstep(reveal-0.036,reveal+0.09,phase));
  `,
  burn: `
    if (lane<1.5) {
      power *= 0.47+0.87*smoothstep(0.44,0.69,phase);
      if (variant==3) {
        ${sparkle("q*(1.74+0.83*s.x)+s.z", 0.5)}
        power *= mix(1.,0.06+1.84*glow,smoothstep(0.59,0.70,phase));
      }
    } else {
      power *= 1.-0.76*smoothstep(0.60,0.82,phase);
    }
  `,
};
