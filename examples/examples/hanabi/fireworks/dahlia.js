// Large, slow-burning stars. Alternating tips bloom late.
export default {
  variants: ["大星彩珠", "内外迟开", "无芯彩星", "缎带"],
  stars: 124,
  drag: 1.15,
  gravity: 1.26,
  life: 2.48,
  trail: 0.88,
  shape: `
    paint = mix(secondary,primary,step(0.35,s.x));
    ash = mix(paint,copper,0.18);
    speed *= 0.93 + 0.1 * s.z;
    // A dahlia burns mostly at the tip. Large stars decelerate more
    // slowly than a spray of fines and retain a soft, short fringe.
    tip *= 2.01; filament *= 0.36;
    strand *= 0.71;
    life = model.w*(0.89+0.17*s.y);
    fadeStart = 0.81;
    if (variant==1) {
      var outerD: f32 = step(0.45,id);
      speed *= 0.55+0.45*outerD; delay += (0.26+0.13*s.z)*outerD;
      tip *= 1.22-0.42*outerD;
      paint = mix(secondary,primary,outerD); ash = paint*0.67;
    }
    if (variant==2) {
      speed = 0.985+0.07*s.z;
      paint = mix(primary,secondary,step(0.5,id)); ash=paint;
      filament = 0.; strand *= 0.25; tip *= 0.79;
    }
    if (variant==3) { strand *= 2.35; speed *= 0.87; filament *= 3.64; }
  `,
  motion: `
    if (variant==3) {
      // A brief sideways thrust decays. Sparks leave on the old tangent.
      var brakeD: f32 = exp(-1.94*q);
      var sweepD: f32 = 1.-brakeD*(1.+1.94*q)+3.76*q*brakeD*coast;
      pos += vec3f(-dir.z,0.,dir.x)*radius*(0.27+0.15*s.x)*sweepD;
    }
  `,
  burn: `
    var edgeD: f32 = phase+0.058*(id-0.5);
    tint = mix(tint,heart,smoothstep(0.47,0.76,edgeD));
    power *= (0.83+0.24*s.x)*(1.-0.23*smoothstep(0.49,0.56,edgeD)+0.26*smoothstep(0.56,0.63,edgeD));
  `,
};
