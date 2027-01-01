// Two complete spherical layers. An oblique colour change travels over
// the blue-white edge just as the small red core opens. No light trails.
export default {
  sideOnly: true,
  variants: ["冰蓝绯芯"],
  stars: 568,
  drag: 1.55,
  gravity: 0.99,
  life: 2.61,
  trail: 0.27,
  shape: `
    var insideF: f32 = step(408.,star);
    var zF: f32 = mix((star+0.5)/204.,(star-407.5)/80.,insideF)-1.;
    dir = normalize(vec3f(vec2f(cos(angle),sin(angle))*sqrt(max(0.,1.-zF*zF)),zF)+(s-0.5)*0.043);
    speed = mix(0.925+0.047*s.x,0.438+0.078*s.x,insideF);
    delay = 0.036*s.z+insideF*(0.24+0.058*s.y);
    life = model.w-delay+0.077*(s.x-0.5);
    fadeStart = 0.84;
    filament = 0.;
    tip = 1.43+0.16*insideF;
  `,
  burn: `
    if (star<408.) {
      var waveF: f32 = q-0.44*(0.73*dir.y-0.66*dir.x+0.18*dir.z)-0.09*id;
      tint = mix(primary,heart,smoothstep(0.84,1.17,waveF));
      power *= 0.99+0.31*smoothstep(0.83,1.1,waveF);
    } else {
      tint = mix(secondary,vec3f(1.,0.24,0.055),smoothstep(1.13,1.65,q)*s.y);
      power *= 1.19*smoothstep(0.,0.064,q);
    }
  `,
};
