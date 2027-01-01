// Low, warm charcoal fire with staggered forks, inspired by Edo wabi.
const forkAge = "q-(0.81+0.76*s.z)";
export default {
  variants: ["和火松针", "老松枝垂", "茶火乱枝", "散穗余炭"],
  stars: 512,
  drag: 1.28,
  gravity: 1.46,
  life: 3.62,
  trail: 1.68,
  shape: `
    var twig: f32 = floor(star/8.);
    var a: f32 = twig*2.399963+noiseKey;
    var z: f32 = (twig+0.5)/32.-1.;
    dir = vec3f(sqrt(1.-z*z)*vec2f(cos(a),sin(a)),z);
    s.x = fract(0.754878*twig+0.017*noiseKey);
    s.z = fract(0.56984*twig+0.081*noiseKey);
    delay = 0.024*s.x;
    speed = 0.66+0.22*s.x;
    if (variant==1) { dir.y = 0.43+dir.y*0.64; gravity *= 1.39; }
    if (variant==2) { speed *= 0.37+0.66*s.z; strand *= 0.62; }
    if (variant==3) { dir = vec3f(cos(a),0.12+0.32*z,sin(a)); }
    paint = vec3f(1.,0.26+0.13*s.z,0.038);
    ash = vec3f(0.78,0.122,0.012);
    life = model.w*(0.89+0.13*s.y);
    glitter = 1.73;
    tip = 0.81;
  `,
  motion: `
    var fork: f32 = ${forkAge};
    if (fork>0.) {
      var forkSide: f32 = 2.*f32(u32(star)%2u)-1.;
      var axis: vec3f = normalize(vec3f(-dir.z,0.,dir.x));
      var split: vec3f = dir*0.17+axis*forkSide*0.077;
      if (variant==1) { split = vec3f(0.,-0.18,0.)+axis*id*forkSide*0.23; }
      if (variant==2) { split = cross(dir,axis)*forkSide*0.28; }
      if (variant==3) { split = axis*forkSide*0.29+vec3f(0.,0.41*s.y,0.); }
      var jet: f32 = exp(-2.4*fork);
      pos += split*radius*(1.-jet+2.4*jet*coast*smoothstep(0.,0.043,fork));
      var endAge: f32 = max(0.,fork-0.43-0.27*s.x);
      var ember: vec3f = vec3f(s.y,id,fract(0.618*star))-0.5;
      var lastJet: f32 = exp(-3.3*endAge);
      pos += ember*radius*0.23*(1.-lastJet+3.3*lastJet*coast*smoothstep(0.,0.032,endAge));
    }
  `,
  burn: `
    power *= mix(0.176,0.88,smoothstep(0.,0.21,${forkAge}))*(1.-0.69*min(phase,1.));
  `,
};
