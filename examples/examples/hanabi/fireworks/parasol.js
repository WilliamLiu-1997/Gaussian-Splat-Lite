import { sparkle } from "../engine/shaders/sparkle.js";

export default {
  variants: ["银伞碎雷", "金棕红穗", "双檐流苏", "孔雀伞"],
  stars: 1040,
  drag: 1.14,
  gravity: 1.77,
  life: 3.84,
  trail: 1.37,
  shape: `
    if (id>0.31) {
      var rib: f32 = floor(star/32.)*2.39996+noiseKey;
      var pitch: f32 = 0.95*s.x+0.05*s.z;
      var rim: f32 = 0.34+0.69*sqrt(pitch);
      var vault: f32 = 0.68-0.73*pitch*pitch;
      if(variant==1) { rib = floor(star/87.)*2.39996+noiseKey; vault += 0.21; }
      if(variant==2) { vault += 0.36*step(0.57,s.y)-0.15; rim *= 1.-0.29*step(0.57,s.y); }
      if(variant==3) { rib = 0.46+2.24*fract(star*0.016); vault = sin(rib)*rim; }
      dir = vec3f(cos(rib)*rim,vault,sin(rib)*rim)+(s-0.5)*0.037;
      if(variant==3) { dir.z *= 0.25; }
      paint = primary; ash = mix(primary,honey,0.12);
      gravity *= 0.72+1.15*pitch; strand *= 1.49; scatter *= 0.58;
    } else {
      speed *= 0.34;
      dir.y += 0.33;
      strand *= 0.22;
      paint = heart; ash = secondary;
      filament *= 0.19;
      life *= 0.74;
    }
  `,
  burn: `
    if(id<=0.31) {
      ${sparkle("q*(2.42+1.27*s.x)+s.y", 0.38)}
      power *= (0.024+2.51*glow)*smoothstep(0.61,1.12,q)*(1.-smoothstep(1.61,2.31,q));
    } else if(variant!=0) {
      var late: f32 = hot*smoothstep(0.97,1.43,q)*smoothstep(0.47,0.76,s.x);
      tint = mix(tint,secondary,late);
      power *= 1.+0.53*late;
    }
  `,
};
