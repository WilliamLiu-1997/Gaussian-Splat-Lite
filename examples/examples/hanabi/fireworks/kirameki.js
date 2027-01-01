import { incandescent, scintillate } from "../engine/shaders/sparkle.js";

// Double-coloured pointillism. Complementary layers alternate, clouds of
// sparks wander in phase inside a band, and the late break lingers.
export default {
  variants: ["绿橙交闪", "绿芯银点灭", "五芯碎银雨", "虹色返咲"],
  stars: 1380,
  drag: 1.34,
  gravity: 1.17,
  life: 4.11,
  trail: 0.67,
  shape: `
    var shellId: f32 = step(0.31,s.z);
    speed = (0.63+0.36*shellId)*(0.98+0.045*s.x);
    paint = mix(vec3f(0.075,1.,0.22),vec3f(1.,0.212,0.017),shellId);
    if(variant==1) {
      paint = mix(vec3f(0.067,0.95,0.32),vec3f(0.77,0.88,1.),shellId);
      strand *= 0.61+1.93*shellId;
    }
    if(variant==2) {
      var tier: f32 = floor(5.999*sqrt(s.z));
      speed = (1.+tier)*0.166*(0.98+0.04*s.x);
      paint = mix(primary,secondary,step(0.5,f32(u32(tier)%2u)));
      delay += (5.-tier)*0.063;
      strand *= 0.73;
    }
    if(variant==3) {
      speed = 0.89+0.17*s.z;
      var washK: f32 = 0.57*dir.x+0.72*dir.y+0.38*dir.z+0.22*(s.x-0.5);
      paint = mix(mix(heart,secondary,smoothstep(-0.39,-0.21,washK)),primary,smoothstep(0.18,0.36,washK));
    }
    tip *= 1.16;
    filament *= 0.21;
    ash = mix(paint,honey,0.24);
    life = model.w*(0.78+0.24*s.y);
  `,
  burn: `
    var ignition: f32 = 0.51+0.28*id;
    // First pulses read as complementary layers. Burn variation loosens
    // the synchronisation, leaving isolated glints late in the fall.
    var sparkleClock: f32 = (q-ignition)*(1.29+0.19*s.x)+0.49*step(0.31,s.z)+0.094*s.y;
    if (variant==1) {
      ignition += 0.28*dir.y+0.22*s.y;
      sparkleClock = (q-ignition)*(1.68+0.91*s.y)+0.46*id;
    }
    if (variant==2) {
      ignition = 0.76+0.73*speed+0.33*id;
      sparkleClock = (q-ignition)*(1.89+1.01*s.x)+0.41*s.y;
      tint = mix(tint,vec3f(0.91,0.95,1.),smoothstep(ignition-0.21,ignition+0.27,q));
    }
    if(variant==3) {
      ignition = 1.36-0.42*dir.y+0.45*s.y;
      sparkleClock = (q-ignition)*(1.56+0.72*s.x)+0.097*id;
      power *= 1.-0.978*smoothstep(0.43,0.89,q)+0.978*smoothstep(ignition,ignition+0.072,q);
      tint = mix(tint,tint.zxy,smoothstep(ignition-0.15,ignition+0.32,q));
    }
    ${scintillate("sparkleClock", 0.49)}
    var glint: f32 = smoothstep(ignition-0.11,ignition+0.13,q);
    var spentK: f32 = smoothstep(0.62,0.86,phase);
    power *= mix(0.67,0.033+(1.94-0.57*spentK)*glow,glint);
    ${incandescent("glint")}
  `,
};
