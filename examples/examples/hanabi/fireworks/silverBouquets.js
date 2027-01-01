// Bright gold carriers split into small silver clusters. Only the carriers
// shed sparks. Their daughters share the same trajectory up to the split.
const split = "q-(0.53+0.35*s.x+0.09*dir.y)";
export default {
  sideOnly: true,
  variants: ["金引银簇"],
  stars: 648,
  drag: 1.57,
  gravity: 1.08,
  life: 2.49,
  trail: 0.75,
  shape: `
    var packet: f32 = floor(star/9.);
    var leading: f32 = 1.-step(0.5,star-9.*packet);
    var zB: f32 = (packet+0.5)/36.-1.;
    var turnB: f32 = packet*2.399963+noiseKey;
    s.x = fract(packet*0.754878+noiseKey*0.053);
    s.z = fract(packet*0.56984+noiseKey*0.093);
    dir = vec3f(vec2f(cos(turnB),sin(turnB))*sqrt(1.-zB*zB),zB);
    delay = 0.04*s.z;
    speed = 0.79+0.084*s.x;
    tip = 1.17+0.53*leading;
    filament = 1.14*leading;
    life = model.w*(0.83+0.16*s.z+0.034*s.y);
    fadeStart = 0.8;
    paint = mix(heart,primary,leading);
    ash = mix(copper,primary,0.4);
  `,
  motion: `
    var openingB: f32 = max(0.,${split});
    if (u32(star)%9u!=0u && openingB>0.) {
      var depthB: f32 = (f32(u32(star)%9u)-0.5)*0.25-1.;
      var sprayB: vec3f = vec3f(vec2f(cos(angle),sin(angle))*sqrt(1.-depthB*depthB),depthB);
      pos += radius*(1.-exp(-4.4*openingB))*sprayB*(0.078+0.057*id);
    }
  `,
  burn: `
    var ageB: f32 = ${split};
    if (u32(star)%9u==0u) {
      power *= 1.-smoothstep(-0.05,0.21,ageB);
    } else {
      tint = mix(heart,secondary,0.27*smoothstep(0.37,0.97,ageB));
      power *= smoothstep(0.,0.08,ageB)*(0.97+0.56*exp(-5.*max(ageB,0.)));
    }
  `,
};
