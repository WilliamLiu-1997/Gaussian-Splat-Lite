// Each crown rib breaks into a pendant and two fine lateral streamers.
// All three inherit one ballistic path until the fork opens.
const fork = "q-(1.13+0.56*s.z+0.36*dir.y)";

export default {
  variants: ["金冕垂珠", "双层银钿", "斜冠流苏", "三重星帘"],
  stars: 720,
  drag: 1.14,
  gravity: 3.08,
  life: 4.67,
  trail: 3.06,
  shape: `
    var rib: f32 = floor(star/3.);
    var tier: f32 = f32(u32(rib)%3u);
    s.x = fract(0.754878*rib+0.0137*noiseKey);
    s.z = fract(0.56984*rib+0.031*noiseKey);
    var az: f32 = rib*2.399963+noiseKey;
    var rim: f32 = 0.93+0.149*s.x;
    var height: f32 = 0.23+0.52*s.x*s.x;
    var silver: f32 = step(0.82,s.z);
    delay = 0.036*s.x;
    if (variant==1) {
      var inset: f32 = 1.-step(0.5,tier);
      rim = 1.07-0.47*inset;
      height = 0.22+0.49*inset+0.15*cos(2.*az);
      gravity *= 1.07-0.32*inset;
      delay += 0.19*inset; silver = 1.-inset;
    } else if (variant==2) {
      height = 0.34+0.45*cos(az)+0.13*s.x;
      rim *= 1.04-0.27*cos(az);
      delay += 0.16*(1.-cos(az));
      silver = step(0.,sin(az));
    } else if (variant==3) {
      rim = 1.19-0.39*tier;
      height = 0.062+0.33*tier+0.16*(s.x-0.5);
      delay += 0.127*tier;
      gravity *= 1.19-0.12*tier;
      silver = 1.-abs(tier-1.);
    }
    dir = vec3f(rim*cos(az),height+0.24*(s.z-0.5),rim*sin(az));
    speed = 0.92+0.106*s.x;
    life = model.w*(0.84+0.15*s.z+0.048*s.y);
    fadeStart = 0.879;
    paint = mix(vec3f(1.,0.64,0.17),vec3f(0.81,0.92,1.),silver);
    ash = mix(copper,paint,0.45+0.4*silver);
    scatter = 0.43; glitter = 1.72; filament = 1.34; tip = 0.98;
  `,
  motion: `
    var branchAge: f32 = max(0.,${fork});
    var tine: f32 = f32(u32(star)%3u)-1.;
    var turn: f32 = exp(-1.43*branchAge);
    var outflow: f32 = 1.-turn+1.43*turn*coast*smoothstep(0.,0.06,branchAge);
    var tangent: vec3f = normalize(vec3f(-dir.z,0.,dir.x));
    var spray: vec3f = tangent*tine*(0.086+0.082*s.x);
    spray.y = 0.034*abs(tine)-0.148*(1.-abs(tine));
    pos += radius*spray*outflow;
    var jewel: vec3f = mix(secondary,heart,1.-abs(tine));
    paint = mix(paint,jewel,smoothstep(0.13,0.54,branchAge));
    tip *= 1.+0.59*smoothstep(0.21,0.64,branchAge);
  `,
  burn: `
    var spreadB: f32 = smoothstep(0.,0.19,${fork});
    if (lane<1.5) {
      power *= mix(0.38,1.28,spreadB);
    } else {
      power *= mix(0.54,0.94,spreadB)*(1.-0.39*smoothstep(0.67,0.96,phase));
    }
  `,
};
