// Eight bunches of thin radial comets with separate forks in each bunch.
export default {
  variants: ["八方束光", "八方双叉", "长短十六方", "八方飞旋"],
  stars: 384,
  drag: 1.18,
  gravity: 1.18,
  life: 2.73,
  trail: 1.37,
  shape: `
    var ray: f32 = floor(star/48.);
    var sideH: f32 = f32(u32(star)%2u);
    var thetaH: f32 = 0.785398*ray+0.13*sin(noiseKey);
    var forkH: f32 = (s.x-0.5)*0.155;
    speed = 0.826+0.204*s.z;
    life = model.w*(0.95+0.073*s.x); fadeStart=0.83;
    if (variant==1) { forkH = (sideH-0.5)*0.32+forkH*0.51; }
    if (variant==2) {
      thetaH += 0.392699*sideH;
      speed *= 1.-0.34*sideH;
      delay += 0.17*sideH;
    }
    var pitchH: f32 = 0.44*sin(3.*thetaH+0.21*noiseKey);
    dir = normalize(vec3f(cos(thetaH+forkH),sin(thetaH+forkH),pitchH+(s.y-0.5)*0.16));
    if (variant==3) {
      var yawH: f32 = 2.399963*ray+noiseKey;
      var highH: f32 = (ray+0.5)/4.-1.;
      var spanH: f32 = sqrt(1.-highH*highH);
      dir = normalize(vec3f(spanH*cos(yawH),highH,spanH*sin(yawH))+(s-0.5)*0.19);
      speed *= 0.81+0.23*fract(ray*0.619+noiseKey*0.07);
    }
    paint = mix(primary,secondary,step(0.6,sideH));
    ash = mix(copper,paint,0.46);
    filament *= 0.84;
  `,
  motion: `
    if (variant==3) {
      var bend: f32 = (0.43+0.39*s.z)*(1.-exp(-1.17*q));
      var sideB: vec3f = normalize(vec3f(-dir.z,0.,dir.x));
      pos += (distanceOut+radialSpeed*coast)*(dir*(cos(bend)-1.)+sideB*sin(bend));
    }
  `,
  burn: `tint = mix(tint,heart,smoothstep(0.52,0.84,phase+0.05*(s.z-0.5)));`,
};
