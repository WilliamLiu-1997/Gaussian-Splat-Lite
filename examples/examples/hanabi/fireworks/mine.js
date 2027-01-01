// Dense low fountains open underneath the larger aerial shells.
export default {
  variants: ["花束", "双喷泉", "银柱", "星瀑"],
  ground: true,
  stars: 515,
  drag: 1.12,
  gravity: 3.06,
  life: 1.72,
  trail: 0.97,
  shape: `
    var a: f32 = (s.x+s.y-1.0)*0.88;
    delay = floor(id*3.)*0.74 + s.x*0.12;
    paint = mix(primary,secondary,step(0.42,s.x));
    speed = 0.4 + s.z*0.99;
    if (variant==1) {
      a = 0.36*sign(id-0.5)+a*0.39;
      delay = floor(s.z*2.)*0.89+s.y*0.35+0.3*step(0.5,id);
    }
    if (variant==2) {
      a *= 0.18; speed *= 1.29; delay = id*1.52; strand *= 1.45;
    }
    if (variant==3) {
      a *= 0.62; delay = 0.25*s.x+0.85*step(0.63,id);
      speed = 1.12+0.13*s.z; gravity *= 1.4;
    }
    var depthM: f32 = fract(star*0.754878+0.033*noiseKey)-0.5;
    dir = vec3f(sin(a),cos(a),0.65*depthM);
    // The hot centre outruns the wider, softer spray at the edges.
    speed *= 1.09-0.23*abs(depthM)-0.12*abs(a);
    gravity *= 1.31;
    drag *= 0.87+0.26*s.y;
    life *= 0.76+0.36*s.z;
    ash = mix(copper,paint,0.19); glitter = 1.71;
    tip *= 0.92;
  `,
  motion: `
    if (variant==3) {
      var carryM: f32 = max(0.,q-0.5);
      var brakeM: f32 = exp(-2.83*carryM);
      pos.x += radius*(s.z-0.5)*0.77*(1.-brakeM+2.83*brakeM*coast*smoothstep(0.,0.06,carryM));
    }
  `,
};
