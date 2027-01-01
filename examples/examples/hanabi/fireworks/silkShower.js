import { sparkle } from "../engine/shaders/sparkle.js";

// Fast, light stars hang above the opening curtain. Heavier breaks shed
// longer ribbons. The drag of each star also governs its detached grains.
export default {
  variants: ["浮光银丝", "金砂骤雨", "斜风雾锦", "绛霞流瀑"],
  stars: 696,
  drag: 1.31,
  gravity: 1.86,
  life: 3.12,
  trail: 1.61,
  shape: `
    var sheen: vec3f = vec3f(0.85,0.93,1.);
    life = model.w*(0.85+0.15*s.z);
    if (variant<2) { coolingTail = 0.34+0.33*s.x; }
    speed *= 0.78+0.26*s.x;
    if (variant==0) {
      var fine: f32 = step(0.23,id);
      dir.y = 0.29+0.61*dir.y;
      gravity *= 0.42;
      speed *= 1.03-0.35*fine*s.z;
      tip *= 0.89+0.28*fine;
      paint = mix(sheen,primary,0.73*fine*step(0.54,s.x));
      ash = mix(heart,sheen,0.53);
      strand *= 0.94-0.68*fine;
      filament *= 0.97-0.83*fine;
      scatter *= 0.66;
    } else if (variant==1) {
      dir.y = 0.11+0.81*dir.y;
      dir.x *= 1.09;
      gravity *= 1.25+0.42*s.z;
      paint = mix(primary,secondary,s.x*s.x);
      ash = mix(copper,honey,0.45+0.35*s.y);
      glitter *= 1.97; strand *= 1.61; scatter *= 0.67;
      filament *= 1.25; tip *= 0.92;
    } else if (variant==2) {
      var tuft: f32 = floor(star/12.);
      var bearing: f32 = noiseKey+tuft*2.399963;
      var pitch: f32 = 0.92-1.39*fract(0.37813*tuft+0.18);
      var breadth: f32 = sqrt(1.-pitch*pitch);
      dir = vec3f(breadth*cos(bearing),pitch,breadth*sin(bearing))+(s-0.5)*0.119;
      dir.y += 0.25*dir.x;
      speed = 0.79+0.16*fract(0.75488*tuft)+0.12*s.z;
      strand *= 1.18; scatter *= 0.65;
      paint = mix(primary,secondary,smoothstep(-0.54,0.41,dir.z));
      ash = mix(sheen,paint,0.39);
    } else {
      var slow: f32 = step(0.62,id);
      dir.y = 0.32+0.64*dir.y;
      dir.y += slow*0.41;
      speed *= 1.08-0.54*slow;
      gravity *= 1.52-1.07*slow;
      delay += slow*(0.18+0.21*s.y);
      paint = mix(secondary,primary,slow);
      ash = mix(copper,primary,slow);
      strand *= 1.39-0.87*slow;
      filament *= 1.19-0.74*slow;
      tip *= 0.88+0.49*slow;
    }
  `,
  motion: `
    if (variant==1) {
      paint = mix(paint,secondary,smoothstep(0.48,0.85,phase));
    } else if (variant==2) {
      pos.x += (2.36+0.73*dir.y)*advect;
      pos.z -= (1.34+0.65*s.z)*advect;
      paint = mix(paint,heart,smoothstep(0.39,0.84,phase));
    } else if (variant==3 && id<0.62) {
      paint = mix(paint,heart,smoothstep(0.38,0.64,phase));
    }
  `,
  burn: `
    ${sparkle("q*(1.27+1.23*s.y)+0.68*id+0.45*s.z", 0.54)}
    if (variant==0) {
      var catchSilk: f32 = smoothstep(0.22,0.56,phase+0.14*s.z);
      power *= mix(0.78,0.11+1.72*glow,catchSilk);
    } else if (variant==1) {
      power *= mix(0.83,0.18+1.74*glow,smoothstep(0.29,0.67,phase));
    } else if (variant==2) {
      power *= 0.66+0.49*glow;
    } else if (id>=0.62) {
      power *= smoothstep(0.37,0.73,q)*(0.86+0.43*glow);
    } else {
      power *= mix(0.72,0.14+1.64*glow,smoothstep(0.45,0.78,phase));
    }
  `,
};
