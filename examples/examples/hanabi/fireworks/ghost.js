// Ghost shell. Successive sectors light up on the same expanding front.
export default {
  variants: ["追光环", "双向回旋", "幽灵纬线", "螺旋隐现"],
  stars: 800,
  drag: 1.45,
  gravity: 1.02,
  life: 3.44,
  trail: 0.38,
  shape: `
    // The dark intervals are part of the effect. A short trace must not
    // bridge successive coloured portions of the same moving star.
    strand *= 0.32; filament *= 0.12;
    speed = 0.967+0.047*s.z;
    tip *= 1.31;
    life *= 0.93+0.12*s.x;
  `,
  burn: `
    var clockGhost: f32 = q+0.074*(s.x-0.5)+0.023*dir.z;
    var azimuth: f32 = atan2(dir.y+0.21*dir.z,dir.x-0.17*dir.z);
    var wavefront: f32 = azimuth-3.3*q;
    if(variant==1){ wavefront = 3.0*abs(azimuth)+4.8*q; }
    if(variant==2){ wavefront = dir.y*10.0+q*5.5; }
    if(variant==3){ wavefront = azimuth*3.0+dir.z*8.-q*5.3; }
    var lightGate: f32 = smoothstep(0.16,0.76,cos(wavefront+0.31*(s.y-0.5)));
    var restG: f32 = 1.-smoothstep(0.27,0.67,clockGhost+0.085*dir.y);
    var relightG: f32 = smoothstep(0.68,0.78,clockGhost);
    tint = mix(primary,secondary,smoothstep(0.46,0.73,clockGhost));
    tint = mix(tint,heart,smoothstep(1.71,2.16,clockGhost+0.21*dir.y));
    power *= 0.008+0.81*restG+1.47*relightG*lightGate;
  `,
};
