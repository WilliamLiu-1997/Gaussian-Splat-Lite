import { sparkle } from "../engine/shaders/sparkle.js";

// Sydney 2022: crackling gold willow, sky-blue umbrella and silver waterfall.
// Sydney 2021: white strobe with little independently spinning silver comets.
const burst = "q-(1.03+0.68*s.z+0.19*dir.y)";
export default {
  variants: ["黄绿闪金柳", "天蓝垂伞", "空中银瀑", "白闪银旋风"],
  stars: 1080,
  drag: 1.29,
  gravity: 2.07,
  life: 3.13,
  trail: 1.37,
  shape: `
    var silverH: vec3f = vec3f(0.79,0.89,1.);
    life = model.w*(0.84+0.16*s.y);
    if (variant==0) {
      // One carrier for six crackle grains, all sharing the same fuse.
      var stemH: f32 = floor(star/6.);
      var phiH: f32 = stemH*2.399963+noiseKey;
      var riseH: f32 = (stemH+0.5)/90.-1.;
      var rimH: f32 = sqrt(1.-riseH*riseH);
      s.x = fract(0.754878*stemH+0.017*noiseKey);
      s.z = fract(0.56984*stemH+0.081*noiseKey);
      dir = vec3f(rimH*cos(phiH),0.31+0.68*riseH,rimH*sin(phiH));
      delay = 0.04*s.z; speed = 0.88+0.18*s.x;
      strand *= 1.63; gravity *= 1.24;
      filament *= 1.34;
      paint = vec3f(1.,0.69,0.17); ash = mix(copper,honey,0.62);
    } else if (variant==1) {
      // A filled parachute-like cap. Outer stars leave fastest, burn
      // longest and descend sooner than the feather-light central stars.
      var edgeH: f32 = sqrt(s.x);
      var highH: f32 = 0.82*sqrt(1.-s.x)-0.11*s.x;
      dir = vec3f(edgeH*cos(angle),highH,edgeH*sin(angle))+(s-0.5)*0.061;
      speed = 0.91+0.18*edgeH;
      gravity *= 0.41+1.22*s.x;
      life *= 0.74+0.27*edgeH;
      strand *= 0.31+0.93*s.x;
      tip *= 1.18;
      filament *= 0.64;
      paint = mix(vec3f(0.046,0.37,1.),vec3f(0.31,0.82,1.),s.z);
      ash = vec3f(0.046,0.28,1.);
    } else if (variant==2) {
      // A dark outward throw loses horizontal speed before the silver
      // composition lights. Its wide suspended cloud rains straight down.
      drag = 2.88;
      var fallH: f32 = sqrt(s.x);
      dir = vec3f(cos(angle)*fallH,0.22+0.18*s.y-0.31*s.x,sin(angle)*fallH);
      speed = 1.03+0.13*s.z;
      gravity *= 1.76;
      strand *= 1.7;
      life = 2.42+0.98*s.z;
      scatter *= 0.34; tip *= 0.72;
      paint = mix(silverH,vec3f(1.),id);
      ash = silverH; glitter *= 1.47;
    } else {
      paint = silverH; ash = silverH;
      if (star<660.) {
        speed = 0.24+0.63*sqrt(id);
        tip *= 1.27;
        strand *= 0.26; filament *= 0.13;
        paint = vec3f(0.99,0.98,0.93);
        life = 1.41+0.69*s.y;
      } else {
        var spindleH: f32 = floor((star-660.)/12.);
        var depthH: f32 = (spindleH+0.5)/17.5-1.;
        var azH: f32 = noiseKey+2.399963*spindleH;
        dir = vec3f(vec2f(cos(azH),sin(azH))*sqrt(1.-depthH*depthH),depthH);
        s.x = fract(0.754878*spindleH+0.017*noiseKey);
        s.z = fract(0.56984*spindleH+0.081*noiseKey);
        speed = 0.73+0.31*s.x; delay = 0.07*s.z;
        gravity *= 0.55; strand *= 0.47;
        scatter *= 0.48;
        life = 1.68+0.58*s.z;
      }
    }
  `,
  motion: `
    if (variant==0) {
      var ageH: f32 = max(0.,${burst});
      var outH: f32 = exp(-3.7*ageH);
      var jetH: vec3f = radius*vec3f(cos(angle),sin(angle),2.*id-1.)*(0.043+0.081*s.y);
      pos += jetH*(1.-outH+3.7*outH*coast*smoothstep(0.,0.03,ageH));
      var glitterH: vec3f = mix(vec3f(0.14,1.,0.23),vec3f(1.,0.88,0.14),step(0.5,id));
      paint = mix(paint,glitterH,smoothstep(0.09,0.31,ageH));
      ash = mix(ash,glitterH,smoothstep(0.21,0.42,ageH)*0.79);
    } else if (variant==3 && star>=660.) {
      // Each spinning charge turns about its own axis, with exhaust
      // inheriting tangential velocity at the moment of emission.
      var acrossH: vec3f = normalize(vec3f(-dir.y,dir.x,0.));
      var upH: vec3f = cross(dir,acrossH);
      var spinH: f32 = (2.*step(0.5,s.x)-1.)*(10.+5.*s.z);
      var decayH: f32 = exp(-0.86*q);
      var phaseH: f32 = spinH*(1.-decayH)/0.86+6.28*s.x+0.48*(s.y-0.5);
      var turnH: vec3f = acrossH*cos(phaseH)+upH*sin(phaseH);
      var tangentH: vec3f = upH*cos(phaseH)-acrossH*sin(phaseH);
      var plumeH: f32 = radius*(0.086+0.068*s.y);
      var slipH: vec3f = plumeH*decayH*(0.86*turnH+(1.-decayH)*spinH*tangentH);
      pos += plumeH*(1.-decayH)*turnH+slipH*coast;
      dir = dir*radialSpeed+slipH;
      radialSpeed = 1.;
    }
  `,
  burn: `
    if(variant==0){
      ${sparkle("q*(1.95+0.84*id)+s.y", 0.44)}
      var splitH: f32 = ${burst};
      var pulseH: f32 = smoothstep(-0.04,0.04,splitH)*(1.-smoothstep(0.04,0.13,splitH));
      var leaderH: f32 = 1.-step(0.5,f32(u32(star)%6u));
      power *= mix(1.54*leaderH,0.12+1.77*glow,smoothstep(0.,0.09,splitH))+0.79*pulseH;
    } else if (variant==1) {
      power *= 0.19+0.73*smoothstep(0.03,0.59,q);
    } else if (variant==2) {
      var rainH: f32 = 0.49+0.41*s.z+0.11*dir.x;
      power *= (0.006+0.68*smoothstep(rainH,rainH+0.16,q))*(0.73+0.49*id);
    } else if (star<660.) {
      ${sparkle("q*(2.04+1.12*s.z)+id", 0.46)}
      power *= (0.034+2.48*glow)*smoothstep(0.21,0.59,q);
    } else {
      power *= 0.36+0.18*smoothstep(0.32,0.86,q);
    }
  `,
};
