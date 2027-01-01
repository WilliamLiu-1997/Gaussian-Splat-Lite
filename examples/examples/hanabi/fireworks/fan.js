// A shell bank sweeps from left to right (or in mirror image).
export default {
  variants: ["扇扫", "孔雀开屏", "合扇", "双层扇"],
  ground: true,
  stars: 110,
  drag: 0.61,
  gravity: 3.25,
  life: 2.44,
  trail: 1.41,
  shape: `
    var jet: f32 = floor(star/10.);
    var a: f32 = (jet-5.)*0.153 + (s.x-0.5)*0.029;
    var signX: f32 = mix(1.,-1.,step(0.,base.x));
    var fuseF: f32 = fract(0.56984*jet+0.113*noiseKey);
    var chargeF: f32 = fract(0.67*jet+0.51*fuseF+0.217*noiseKey);
    // A shared aperture keeps the paired fans equally wide.
    a *= 0.95;
    delay = jet*0.091 + s.y*0.044;
    speed = 1.731 + 0.095 * s.z + 0.039*sin(1.15*jet);
    if (variant==1) {
      delay = abs(jet-5.)*0.215+0.04*s.y;
      a *= 1.31; speed *= 0.81+0.23*f32(u32(jet)%2u);
    }
    if (variant==2) {
      delay = (5.-abs(jet-5.))*0.19+0.04*s.y;
      speed *= 1.24-0.073*abs(jet-5.);
    }
    if (variant==3) {
      var tier: f32 = step(0.5,id);
      delay = 0.45*tier+0.28*spiral; speed *= 0.64+0.42*tier; a *= 1.32-0.53*tier;
    }
    // Stagger the rake of the tubes in depth without moving the rail.
    a += 0.029*(fuseF-0.5)+0.017*(chargeF-0.5);
    speed *= 0.894+0.068*chargeF;
    strand *= 0.71+0.34*fuseF;
    delay += 0.027*fuseF;
    dir = vec3f(signX*sin(a),cos(a),0.14*(fuseF-0.5)+0.049*(s.z-0.5));
    life *= 0.886+0.15*fuseF;
    gravity *= 1.16+0.21*s.y;
    // A narrow battery still has room to rise above the firing line.
    dir.y *= 1.+0.52*(1.-smoothstep(6.,18.,span));
    paint = mix(primary,secondary,f32(u32(jet)%2u));
    ash = mix(copper,paint,0.37);
    tip *= 1.08; scatter *= 1.03;
    filament *= 1.17; glitter *= 1.29;
  `,
  burn: `
    var tailF: f32 = smoothstep(0.37,0.9,phase);
    tint = mix(tint,copper,0.46*tailF);
    if (lane>1.5) {
      var chipF: f32 = smoothstep(0.26,0.82,chip);
      var ageF: f32 = max(tailF,smoothstep(0.11,0.56,dt));
      power *= mix(1.,0.097+1.6*chipF*step(0.65,u.z),ageF);
    }
  `,
};
