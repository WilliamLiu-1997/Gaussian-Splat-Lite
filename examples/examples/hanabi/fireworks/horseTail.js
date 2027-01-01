// One directional charge throws ropes of sparks across the sky. The drag
// integrator bends each rope down as it loses its initial sideways speed.
export default {
  variants: ["金鬃马尾", "双梢马尾", "银梳斜雨", "碎星流苏"],
  stars: 288,
  drag: 1.14,
  gravity: 2.62,
  life: 4.18,
  trail: 2.66,
  shape: `
    var rib: f32 = floor(star/12.);
    var band: f32 = (rib+0.21+0.58*fract(rib*0.755))/24.;
    var az: f32 = rib*2.39996+noiseKey;
    var side: f32 = 1.-2.*step(0.,base.x);
    var reach: f32 = 0.34+0.67*band;
    var rise: f32 = 0.81-0.39*band*band+0.058*cos(az);
    var depth: f32 = 0.39*sin(az);
    gravity *= 0.81+0.52*band;
    paint = mix(primary,honey,0.34*s.x);
    ash = mix(copper,honey,0.27*s.y);
    if (variant==1) {
      var upper: f32 = f32(u32(rib)%2u);
      reach = 0.42+0.58*band-0.14*upper;
      rise = 0.26+0.55*upper-0.23*band;
      depth += 0.17*(upper-0.5);
      paint = mix(secondary,primary,upper);
      ash = mix(copper,paint,0.46);
    }
    if (variant==2) {
      reach = 0.28+0.72*band;
      rise = -0.46+1.04*band+0.11*sin(az*1.8);
      reach *= 0.91+0.12*cos(az*1.61);
      delay += 0.32*band;
      paint = mix(primary,vec3f(0.89,0.96,1.),0.65);
      ash = mix(paint,secondary,0.27);
      life *= 0.86;
    }
    if (variant==3) {
      var tuft: f32 = floor(rib/3.);
      reach = 0.28+0.097*tuft;
      rise = 0.51+0.15*sin(2.4*tuft);
      depth = 0.24*cos(2.4*tuft);
      strand *= 0.63;
    }
    dir = vec3f(side*reach,rise,depth)+(s-0.5)*0.065;
    speed = 0.89+0.07*s.y+0.088*fract(rib*0.56984);
    tip *= 0.93;
    scatter *= 0.55;
    filament *= 0.84;
    glitter = 1.85;
  `,
  motion: `
    if (variant==3) {
      var opened: f32 = max(0.,q-1.02-0.43*s.z);
      var flare: f32 = 1.-exp(-2.7*(opened+coast*smoothstep(0.,0.06,opened)));
      pos += vec3f(s.x-0.5,-id,s.y-0.5)*radius*0.245*flare;
      paint = mix(paint,heart,flare);
      glitter *= 1.+1.2*flare;
    }
  `,
  burn: `
    power *= (0.61+0.33*s.z)*(1.-0.53*smoothstep(0.57,1.,phase));
    if (variant==0 || variant==2) {
      tint = mix(tint,secondary,0.77*hot*smoothstep(0.62,0.81,phase));
    }
  `,
};
