import { sparkle } from "../engine/shaders/sparkle.js";
// Swimming stars corkscrew out of a single short-lived ball.
export default {
  variants: ["游蜂", "群蜂分流", "飞旋", "流萤"],
  stars: 196,
  drag: 1.43,
  gravity: 1.34,
  life: 2.74,
  trail: 0.79,
  shape: `
    speed *= 0.43+0.39*s.x;
    gravity *= 0.71+0.59*s.z;
    paint = mix(primary,secondary,step(0.69,s.z)); ash = paint*0.76;
    tip *= 1.31;
    if (variant==1) {
      var groupB: f32 = floor(star/14.);
      var hive: f32 = groupB*2.39996+noiseKey;
      var riseB: f32 = (groupB+0.5)/7.-1.;
      var edgeB: f32 = sqrt(1.-riseB*riseB);
      dir = normalize(vec3f(cos(hive)*edgeB,riseB,sin(hive)*edgeB)+(s-0.5)*0.23);
      speed = 0.52+0.31*fract(groupB*0.618+noiseKey*0.117);
    }
    if (variant==2) { dir.y *= 0.56; speed *= 0.84; }
    if (variant==3) { delay += 0.62*id; strand *= 0.44; }
  `,
  motion: `
    // Differentiate both the widening orbit and its rotation at release.
    // A detached grain no longer follows the powered turn of its parent.
    var buzzB: f32 = max(0.,q-0.23-0.39*id);
    var decayB: f32 = exp(-0.93*buzzB);
    var turnB: f32 = (1.-decayB)*(8.2+9.6*s.x)+star;
    var rateB: f32 = 0.93*decayB*(8.2+9.6*s.x);
    var vB: f32 = min(1.,buzzB/0.48);
    var spanB: f32 = radius*(0.071+0.104*s.z);
    var reachB: f32 = spanB*vB*vB*(3.-2.*vB);
    var growthB: f32 = spanB*6.*vB*(1.-vB)/0.48;
    var jetB: vec3f = vec3f(sin(turnB),cos(0.73*turnB),sin(turnB*1.31));
    var tangentB: vec3f = vec3f(cos(turnB),-0.73*sin(0.73*turnB),1.31*cos(1.31*turnB));
    if (variant==2) {
      jetB = 1.54*vec3f(cos(turnB*0.52),sin(turnB),cos(turnB*1.26));
      tangentB = 1.54*vec3f(-0.52*sin(0.52*turnB),cos(turnB),-1.26*sin(1.26*turnB));
    }
    jetB += dir*(0.87+0.34*s.y);
    extraVelocity = growthB*jetB+reachB*rateB*tangentB;
    pos += reachB*jetB+extraVelocity*coast;
  `,
  burn: `
    power *= 0.26+0.74*smoothstep(0.21,0.42,q-0.39*id);
    if (variant==3) {
      ${sparkle("q*(1.32+0.61*s.x)+id", 0.56)}
      power *= 0.095+2.16*glow;
    }
  `,
};
