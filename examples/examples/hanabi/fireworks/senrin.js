// Senrin: one shell carries 21 daughter blooms, each on its own short fuse.
const splitAge = "q-(0.67+0.32*s.z)";

export default {
  variants: ["千轮", "花环", "双生千轮", "星潮"],
  stars: 1512,
  drag: 1.37,
  gravity: 1.15,
  life: 2.75,
  trail: 0.73,
  shape: `
    var pod: f32 = floor(star/72.);
    var az: f32 = pod*2.39996+noiseKey;
    // One drag and wind sample per carrier. Keep s.y for individual petals.
    s.x = fract(0.754878*pod+0.0137*noiseKey);
    s.z = fract(143.17*sin(az));
    var depth: f32 = (pod+0.5)/10.5 - 1.;
    dir = vec3f(sqrt(1.-depth*depth)*vec2f(cos(az),sin(az)),depth);
    speed = 0.71+0.14*s.x;
    life = 2.17+0.32*s.z+0.078*s.y; fadeStart=0.84;
    delay = 0.;
    if (variant==1) {
      dir = vec3f(cos(az),0.91*sin(az),0.41*sin(az)+depth*0.21);
      speed = 0.88; delay = 0.37*fract(az*0.159155);
    }
    if (variant==2) {
      var wing: f32 = f32(u32(pod)%2u)*2.-1.;
      dir = vec3f(0.52*wing,0.22*wing,0.)+dir*0.47;
      delay = 0.23*(wing+1.);
    }
    if (variant==3) { delay = 0.59*(1.-dir.y); }
    paint = honey;
    ash = copper;
    tip *= 0.8;
  `,
  motion: `
    var subTime: f32 = ${splitAge};
    if(subTime>0.) {
      var groupId: f32 = floor(star/72.);
      var a: f32 = angle+0.35*(id-0.5);
      var z: f32 = (f32(u32(star)%72u)+0.5)/36.-1.;
      subTime += coast*smoothstep(0.,0.045,subTime);
      var extent: f32 = radius*(1.-exp(-3.2*subTime))*(0.119+s.y*0.085+0.038*id);
      if (variant==3) { extent *= 0.79+0.21*s.x; }
      pos += vec3f(sqrt(1.-z*z)*vec2f(cos(a),sin(a)),z)*extent;
      paint = mix(primary,secondary,step(0.31,sin(groupId*9.3)));
      paint = mix(paint,heart,step(0.93,cos(groupId*1.4)));
      ash = paint*0.76;
    }
  `,
  burn: `
    var carrier: f32 = 1.-step(0.5,f32(u32(star)%72u));
    power *= mix(0.19*carrier,0.94,smoothstep(0.,0.071,${splitAge}));
  `,
};
