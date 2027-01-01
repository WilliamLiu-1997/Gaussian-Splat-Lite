// Each parent breaks into four or eight stars in its own moving frame.
const branches = "var raysC: u32 = 4u; if (variant==1) { raysC = 8u; }";
const splitAge = "q-(0.74+0.32*s.z)";

export default {
  variants: ["十字星", "八方星", "风车星", "垂星"],
  stars: 272,
  drag: 1.3,
  gravity: 1.16,
  life: 2.62,
  trail: 0.68,
  shape: `
    ${branches}
    var branch: f32 = floor(star/f32(raysC));
    var z: f32 = (branch+0.5)*2.*f32(raysC)/stars-1.;
    var a: f32 = branch*2.399963 + noiseKey;
    s.x = fract(0.754878*branch+0.0137*noiseKey);
    s.z = fract(143.17*sin(a));
    delay = 0.026*s.x;
    if (variant==3) { delay = fract(branch*0.618)*0.58; gravity *= 1.65; }
    dir = vec3f(sqrt(1.0-z*z)*vec2f(cos(a),sin(a)),z);
    speed = 0.65+0.15*s.x; ash = primary;
  `,
  motion: `
    var subTime: f32 = ${splitAge};
    if (subTime>0.) {
      ${branches}
      // Keep the split normal to its own parent, not the screen.
      var a: f32 = 6.283185*(s.x+f32(u32(star)%raysC)/f32(raysC));
      var spinC: f32 = 0.;
      if (variant==2) {
        var turnC: f32 = 1.53+1.26*s.z;
        var brakeC: f32 = exp(-1.59*subTime);
        a += turnC*(1.-brakeC);
        spinC = 1.59*turnC*brakeC;
      }
      var normalC: vec3f = normalize(vec3f(-dir.y,dir.x,0.));
      var rayC: vec3f = normalC*cos(a)+cross(dir,normalC)*sin(a);
      if (variant==3) { rayC.y -= 1.09; rayC *= 0.73; }
      // The head follows the turning ray. A released grain departs on
      // its tangent and no longer rotates with the head.
      var armC: vec3f = rayC+0.17*dir;
      var reachC: f32 = radius*(0.21+0.09*s.y);
      var lengthC: f32 = reachC*(1.-exp(-2.9*subTime));
      extraVelocity += armC*(2.9*(reachC-lengthC))+cross(dir,rayC)*(spinC*lengthC);
      pos += armC*lengthC+extraVelocity*coast;
      paint = secondary; ash = heart;
    }
  `,
  burn: `
    ${branches}
    var carrier: f32 = 1.-step(0.5,f32(u32(star)%raysC));
    var sinceC: f32 = ${splitAge};
    power *= mix(carrier,1.,smoothstep(0.,0.055,sinceC));
    if (lane<1.5 && carrier>0.) {
      var flashC: f32 = smoothstep(-0.013,0.,sinceC)*(1.-smoothstep(0.,0.049,sinceC));
      tint = mix(tint,vec3f(1.,0.89,0.68),flashC);
      size *= 1.+0.48*flashC;
      power *= 1.+0.75*flashC;
    }
  `,
};
