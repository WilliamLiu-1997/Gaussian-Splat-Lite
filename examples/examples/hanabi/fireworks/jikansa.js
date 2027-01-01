// Delayed blooms. In two variants the stars fly unseen before they ignite.
export default {
  variants: ["三叠涟漪", "上弦逐光", "螺旋次第开", "消隐再花"],
  stars: 720,
  drag: 1.26,
  gravity: 1.02,
  life: 2.82,
  trail: 0.69,
  shape: `
    speed = 0.977+0.046*s.x;
    if (variant==0) {
      var layerJ: f32 = step(0.53,id)+step(0.84,id);
      speed *= 1.-0.296*layerJ;
      paint = mix(mix(primary,secondary,step(0.5,layerJ)),heart,step(1.5,layerJ));
    }
    if (variant==1) { paint = mix(primary,secondary,0.5+0.5*dir.y); }
    if (variant==2) {
      var turnJ: f32 = fract(angle*0.159155+0.07*dir.z);
      paint = mix(primary,secondary,turnJ);
    }
    if (variant==3) { speed *= 0.86+0.22*s.x; }
    life = model.w+0.067*(s.z-0.5); fadeStart=0.85;
    ash = paint*0.78;
    tip *= 1.24; filament *= 0.61;
  `,
  burn: `
    if (variant==0) { power *= smoothstep(0.,0.09,q-0.42*(step(0.53,id)+step(0.84,id))); }
    if (variant==2) { power *= smoothstep(0.,0.095,q-1.39*fract(angle*0.159155+0.07*dir.z)); }
    if (variant==1) {
      var waveJ: f32 = q-0.73*(1.+dir.y);
      power *= smoothstep(0.,0.09,waveJ);
      tint = mix(heart,tint,smoothstep(0.01,0.39,waveJ));
    }
    if (variant==3) {
      var returnJ: f32 = smoothstep(1.08,1.19,q+0.13*s.x);
      power *= 1.-smoothstep(0.38,0.79,q+0.14*(s.z-0.5))+returnJ;
      // Finish the change during the dark interval before the new flash.
      tint = mix(tint,mix(secondary,heart,step(0.68,s.z)),smoothstep(0.82,1.075,q+0.13*s.x));
    }
  `,
};
