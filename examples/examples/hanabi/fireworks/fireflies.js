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
  shape: `
    // The very light sparks brake sooner, then drift farther downwind.
    drag *= 0.86+0.44*s.y;
    gravity *= 0.67+0.46*(1.-s.y);
    speed = 0.39+0.65*sqrt(s.x);
    dir.y = dir.y*0.78+0.15;
    paint = mix(primary,secondary,step(0.72,id));
    tip *= 1.21; filament *= 0.12; ash = paint;
    if (variant==1) {
      dir.y = dir.y*0.53+0.26;
      strand *= 2.4; gravity *= 1.28;
      paint = mix(honey,primary,s.z); ash = copper; filament *= 2.3;
    } else if(variant==2) {
      speed *= 0.57+0.41*step(0.47,id);
      dir.x *= 1.18; dir.y *= 0.78;
      paint = mix(primary,heart,step(0.47,id)); ash = paint;
    } else if (variant==3) {
      speed = 0.84+0.19*s.x;
      dir.y += 0.1;
    }
  `,
  motion: `
    pos.x += (0.05+0.09*s.y)*(q-(1.-exp(-0.71*q))/0.71);
    pos.z += 0.67*(s.x-0.5)*(q+coast);
  `,
  burn: `
    var ignite: f32 = 0.38+0.74*s.y;
    ${scintillate("q*(1.31+1.46*s.z)+id", 0.45)}
    var spark: f32 = glow;
    if(variant==1){
      ignite = 0.61+0.63*id;
      spark = 0.19+0.85*spark;
    } else if (variant==2) {
      ignite = 0.56+0.53*(1.+dir.x)+0.27*s.y;
      spark = 0.12+0.92*sqrt(glow);
    } else if (variant==3) {
      ignite = 0.39+0.32*s.y;
      var wave: f32 = q-0.38*dir.y-0.11*s.y;
      spark *= 1.-smoothstep(1.13,1.34,wave)+smoothstep(1.82,2.08,wave);
      tint = mix(tint,heart,smoothstep(1.54,1.88,wave));
    }
    var spentF: f32 = smoothstep(0.62,0.96,phase);
    power *= 0.004+(2.03-0.46*spentF)*spark*smoothstep(ignite,ignite+0.16,q);
  `,
};
