// Clusters of tiny secondary sparks. Random timing gives a fine crackle.
const fuse = "(0.65+1.04*s.z)";
const splitAge = `q-${fuse}`;

export default {
  variants: ["碎金雨", "裂菊", "绣球散星", "分层星尘"],
  stars: 1740,
  drag: 1.31,
  gravity: 1.16,
  life: 2.62,
  trail: 0.74,
  shape: `
    var group: f32 = floor(star/12.);
    var z: f32 = (group+0.5)/72.5 - 1.;
    var theta: f32 = group*2.399963 + noiseKey;
    s.x = fract(0.754878*group+0.0137*noiseKey);
    s.z = fract(143.17*sin(theta));
    delay = 0.026*s.x;
    dir = vec3f(sqrt(1.-z*z)*vec2f(cos(theta),sin(theta)),z);
    speed = 0.79+0.21*s.x;
    if(variant==1){ dir.y *= 0.73; strand *= 1.5; }
    if(variant==2){ speed *= 0.48+0.53*sqrt(s.z); }
    if(variant==3){ speed *= mix(0.5,1.,step(0.,cos(group))); }
    // Leave the attack of a late snap intact without lengthening its decay.
    fadeStart = max(fadeStart,(${fuse}+0.19*id+0.031)/life);
    tip *= 0.76;
  `,
  motion: `
    var crackAge: f32 = ${splitAge};
    if (crackAge>0.) {
      var grainDir: vec3f = vec3f(id,s.y,fract(0.754878*star+0.263*noiseKey))-0.5;
      var spray: vec3f = grainDir*0.18;
      if(variant==1){ spray=dir*grainDir.z*0.32+grainDir*0.052; }
      if(variant==2){ spray=grainDir*(0.12+0.13*s.y); }
      if(variant==3){ spray.y-=0.066+0.12*id; }
      crackAge += coast*smoothstep(0.,0.045,crackAge);
      pos += spray*radius*(1.-exp(-4.8*crackAge));
    }
  `,
  burn: `
    var sparkAge: f32 = ${splitAge};
    var carrier: f32 = 1.-step(0.5,f32(u32(star)%12u));
    // Brief individual snaps, timed from emission so old dust cannot relight.
    var snapC: f32 = sparkAge-0.19*id;
    var flash: f32 = 0.081+2.31*exp(-max(0.,snapC-0.025)*8.7);
    power *= carrier*(1.-smoothstep(-0.076,0.,sparkAge))+flash*smoothstep(0.,0.031,snapC);
    // The carrier dies before the new sparks flash in their own colour.
    tint = mix(tint,secondary,smoothstep(-0.12,0.,snapC));
  `,
};
