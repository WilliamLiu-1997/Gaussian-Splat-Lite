// The glow follows the age of a star at emission. A shed grain keeps the
// colour it had then, even as its parent burns through a second layer.
export default {
  variants: ["霞芯返照", "双彩星霭", "金丝淬银", "绯雨藏星"],
  stars: 1064,
  drag: 1.38,
  gravity: 1.15,
  life: 3.04,
  trail: 0.98,
  shape: `
    fadeStart = 0.76;
    life = model.w*(0.85+0.19*s.z);
    if (variant==0) {
      // A fine scatter of bright inner points holds while the outer
      // trajectories go quiet and then reappear at their moving tips.
      if (id<0.29) {
        speed *= 0.17+0.35*sqrt(s.x);
        strand *= 0.23;
        filament = 0.;
        tip *= 1.33;
        paint = heart;
      } else {
        speed *= 0.91+0.12*s.x;
        strand *= 1.21;
        ash = mix(primary,copper,0.48);
        tip *= 1.14;
      }
    } else if (variant==1) {
      // Thirty-eight loose tufts emerge from the same centre. The stars
      // in each tuft share a bearing, with a spread in speed and burn time.
      var tuft: f32 = floor(star/28.);
      var bearing: f32 = 2.399963*tuft+noiseKey+0.13*(fract(tuft*0.618)-0.5);
      var altitude: f32 = (tuft+0.5)/19.-1.;
      var breadth: f32 = sqrt(1.-altitude*altitude);
      var plume: vec3f = vec3f(breadth*cos(bearing),altitude,breadth*sin(bearing));
      dir = normalize(plume+(s-0.5)*0.31);
      speed = 0.48+0.51*sqrt(id)+0.085*sin(4.36*tuft);
      paint = mix(primary,secondary,step(0.,plume.x-0.37*plume.y+0.49*plume.z));
      ash = mix(paint,heart,0.23);
      tip *= 1.18;
      filament *= 0.51;
      strand *= 0.56;
      life *= 0.93;
    } else if (variant==2) {
      // Fast, long gold needles cool from their roots outwards. The
      // shorter, sharper silver points travel in the gaps between them.
      if (id<0.66) {
        speed = 0.38+0.51*s.x;
        strand *= 0.19;
        filament = 0.;
        paint = vec3f(0.83,0.93,1.);
        ash = paint;
        tip *= 1.16;
      } else {
        speed *= 1.04;
        ash = mix(honey,copper,0.39);
        filament *= 1.68;
        strand *= 1.42;
        scatter *= 0.55;
        glitter *= 1.21;
      }
      life *= 0.90;
    } else {
      // Long red streamers descend over a second fire that remains dark
      // through most of its ascent. The lighter points settle more slowly.
      if (id<0.45) {
        speed = 0.50+0.43*sqrt(s.z);
        dir.y = 0.73*dir.y+0.24;
        gravity *= 1.97;
        strand *= 1.67;
        ash = mix(primary,copper,0.21);
        paint = mix(primary,secondary,s.x);
      } else {
        speed = 0.14+0.66*sqrt(s.x);
        dir.y += 0.19;
        gravity *= 0.68;
        tip *= 1.29;
        strand *= 0.25; filament = 0.;
        paint = heart;
        ash = mix(heart,honey,0.41);
      }
    }
  `,
  burn: `
    if (variant==0) {
      if (id<0.29) {
        var coreTime: f32 = 0.39+0.52*s.z;
        power *= 1.08*smoothstep(coreTime,coreTime+0.14,q)*(1.-smoothstep(1.17,1.98,q));
      } else {
        var returnTime: f32 = 1.12+0.41*id+0.15*dir.x;
        var returnGlow: f32 = smoothstep(returnTime,returnTime+0.14,q);
        power *= 0.82-0.807*smoothstep(0.47,0.79,q+0.14*s.z)+1.07*returnGlow;
        tint = mix(tint,mix(secondary,heart,0.34*hot),returnGlow);
      }
    } else if (variant==1) {
      var plumeTime: f32 = 0.33+0.19*sin(floor(star/28.)*3.91)+0.23*s.y;
      power *= 0.064+0.98*smoothstep(plumeTime,plumeTime+0.19,q);
      tint = mix(tint,heart,smoothstep(1.06,1.53,q)*smoothstep(0.76,0.99,speed));
    } else if (variant==2) {
      if (id<0.66) {
        var flint: f32 = 0.59+0.41*s.x+0.16*s.z;
        power *= 1.29*smoothstep(flint,flint+0.115,q)*(1.-0.67*smoothstep(flint+0.43,flint+1.04,q));
      } else {
        tint = mix(tint,secondary,smoothstep(0.62,0.94,q)*hot);
        power *= 1.-0.77*smoothstep(0.94,1.74,q);
      }
    } else if (id<0.45) {
      power *= 0.91-0.78*smoothstep(1.06,2.15,q+0.27*id);
      tint = mix(tint,copper,0.53*smoothstep(0.9,1.85,q));
    } else {
      var hiddenTime: f32 = 1.16+0.53*s.x-0.31*dir.y+0.21*s.z;
      power *= 1.19*smoothstep(hiddenTime,hiddenTime+0.17,q);
      tint = mix(tint,honey,smoothstep(1.92,2.78,q)*(0.39+0.53*s.y));
    }
  `,
};
