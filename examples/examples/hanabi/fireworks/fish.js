// Three silver fish share one carrier. Short, opposing thrusts leave
// unequal S-shaped wakes, then the stars coast and sink under gravity.
const swimAge = "q-(0.39+0.52*s.z)";

export default {
  variants: ["银鱼分流", "潮间鱼群", "跃水银鳞", "流星潜鱼"],
  stars: 216,
  drag: 1.64,
  gravity: 1.39,
  life: 3.12,
  trail: 0.74,
  shape: `
    var pod: f32 = floor(star/3.);
    var az: f32 = pod*2.399963+noiseKey;
    var z: f32 = (pod+0.5)/36.-1.;
    s.x = fract(0.754878*pod+0.0137*noiseKey);
    s.z = fract(143.17*sin(az));
    delay = 0.026*s.x;
    dir = vec3f(sqrt(1.-z*z)*vec2f(cos(az),sin(az)),z);
    speed = 0.49+0.24*s.x;
    if (variant==1) {
      dir = vec3f(cos(az),0.32*z+0.21*cos(az),0.79*sin(az));
      delay += 0.19*(1.+dir.x);
    }
    if (variant==2) {
      dir = vec3f(0.85*cos(az),0.53+0.51*z,0.78*sin(az));
      gravity *= 1.45;
    }
    if (variant==3) {
      dir.y = 0.26+0.53*dir.y;
      delay += 0.42*s.x;
      strand *= 1.34;
    }
    tip *= 1.21;
    scatter *= 0.53;
    paint = primary;
    ash = mix(primary,copper,0.48);
  `,
  motion: `
    var swim: f32 = ${swimAge};
    if (swim>0.) {
      var ray: f32 = f32(u32(star)%3u)-1.;
      var axis: vec3f = normalize(dir);
      var across: vec3f = normalize(cross(axis,vec3f(0.,1.,0.)));
      var bank: f32 = 6.283185*s.x+2.094395*ray+0.43*(id-0.5);
      var fin: vec3f = across*cos(bank)+cross(axis,across)*sin(bank);
      swim += coast*smoothstep(0.,0.05,swim);
      var glide: f32 = 1.-exp(-1.68*swim);
      var dart: f32 = 1.-exp(-4.5*swim);
      var turn: f32 = 1.-exp(-3.9*max(0.,swim-0.18-0.22*id));
      var returnKick: f32 = 1.-exp(-3.2*max(0.,swim-0.65-0.36*s.y));
      var bend: f32 = (0.19+0.11*id)*dart-0.31*turn*turn+0.19*returnKick*returnKick;
      var drift: vec3f = axis*(0.24+0.14*s.y);
      if (variant==1) { drift.y += 0.13*ray; }
      if (variant==2) { drift.y -= 0.45*glide; }
      if (variant==3) { drift.y = -0.35-0.23*id; drift.x *= 0.58; }
      pos += radius*(drift*glide+fin*bend+cross(axis,fin)*0.09*turn);
      paint = mix(vec3f(0.83,0.94,1.),secondary,0.36*id);
      ash = mix(paint,primary,0.35);
    }
  `,
  burn: `
    var carrier: f32 = 1.-step(0.5,f32(u32(star)%3u));
    power *= mix(0.37*carrier,1.15,smoothstep(0.,0.075,${swimAge}));
    tint = mix(tint,heart,0.62*hot*smoothstep(0.63,0.83,phase));
  `,
};
