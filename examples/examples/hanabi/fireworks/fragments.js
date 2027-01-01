// Seventy-two comets fork into three streamers each. The second break
// sheds four grains from each moving streamer, with independent fuses.
// Both clocks use the emission time, so a spent trail never jumps outward.
const fuses = `
    var armF: f32 = floor(f32(u32(star)%12u)*0.25);
    var seedF: f32 = fract(s.x*7.31+armF*0.618034);
    var splitAtF: f32 = (0.53+0.47*s.z);
    if (variant==1) { splitAtF += 0.18+0.18*dir.y; }
    if (variant==2) { splitAtF -= 0.11-0.23*s.x; }
    if (variant==3) { splitAtF -= 0.27; }
    var shedAtF: f32 = splitAtF+0.26+0.47*seedF;
`;
const clocks = `${fuses}
    var ageF: f32 = q-splitAtF;
    var dustF: f32 = q-shedAtF;
`;

export default {
  variants: ["流彩碎锋", "金丝坠珠", "层雷碎银", "余烬轻飘"],
  stars: 864,
  drag: 1.46,
  gravity: 1.24,
  life: 2.71,
  trail: 0.81,
  shape: `
    var packetF: f32 = floor(star/12.);
    s.x = fract(0.7548777*packetF+0.0117*noiseKey);
    s.z = fract(0.5698403*packetF+0.0189*noiseKey);
    var highF: f32 = (packetF+0.5)/36.-1.;
    var azF: f32 = packetF*2.399963+noiseKey+0.24*s.x;
    var rimF: f32 = sqrt(1.-highF*highF);
    dir = vec3f(rimF*cos(azF),highF,rimF*sin(azF));
    speed = 0.71+0.21*s.x;
    delay = 0.024*s.z;
    life = model.w*(0.81+0.21*s.y);
    ash = mix(primary,honey,0.52);
    scatter *= 0.65;
    if (variant==1) {
      dir.y = 0.31+0.65*highF;
      strand *= 1.65; gravity *= 1.58;
      paint = honey; ash = copper;
    } else if (variant==2) {
      speed *= 0.44+0.72*sqrt(s.z);
      strand *= 0.62; filament *= 0.74;
    } else if (variant==3) {
      speed *= 0.81; dir.y = 0.34+0.61*highF;
      life *= 0.78; strand *= 0.51;
      filament *= 0.65;
    }
  `,
  // The gold variant's fuse depends on the final, deflected direction.
  fuse: `
    ${fuses}
    life = max(life,shedAtF+1.2+0.16*id);
    fadeStart = max(fadeStart,(shedAtF+0.64)/life);
  `,
  motion: `
    ${clocks}
    if (ageF>0.) {
      var tanF: vec3f = normalize(vec3f(-dir.z,0.,dir.x));
      var turnF: f32 = 6.283185*s.z+2.094395*armF+0.68*seedF;
      var kickF: vec3f = tanF*cos(turnF)+cross(dir,tanF)*sin(turnF);
      var forkF: vec3f = dir*0.15+kickF*(0.11+0.18*seedF);
      if (variant==1) { forkF = kickF*0.105+vec3f(0.,-0.24-0.22*seedF,0.); }
      if (variant==2) { forkF = kickF*0.12+dir*0.058; }
      if (variant==3) { forkF = kickF*0.15+dir*0.19; }
      var stopF: f32 = exp(-2.29*ageF);
      pos += radius*forkF*(1.-stopF+2.29*stopF*coast*smoothstep(0.,0.059,ageF));
      // Only one existing tip in each group continues through a fork.
      // New tips light in their own colour. Let the old one cool into it.
      var branchInkF: vec3f = mix(secondary,primary,step(0.68,seedF));
      if (u32(star)%12u==0u) {
        branchInkF = mix(paint,branchInkF,smoothstep(0.,0.24,ageF));
      }
      paint = branchInkF;
      ash = mix(paint,honey,0.35);
      if (u32(star)%4u==0u) {
        paint = mix(paint,heart,smoothstep(-0.14,0.14,dustF));
      } else {
        paint = heart;
      }
      if (dustF>0.) {
        var bearingF: f32 = 6.283185*id;
        var zF: f32 = 2.*s.y-1.;
        var dustDirF: vec3f = vec3f(sqrt(max(0.,1.-zF*zF))*vec2f(cos(bearingF),sin(bearingF)),zF);
        var driftF: f32 = 0.066;
        if (variant==1) { dustDirF.y -= 1.26; }
        if (variant==2) { driftF = 0.182; }
        if (variant==3) { driftF = 0.036; }
        var brakeF: f32 = exp(-3.35*dustF);
        pos += radius*driftF*dustDirF*(1.-brakeF+3.35*brakeF*coast*smoothstep(0.,0.044,dustF));
      }
    }
  `,
  burn: `
    ${clocks}
    var leadF: f32 = 1.-step(0.5,f32(u32(star)%12u));
    var midF: f32 = 1.-step(0.5,f32(u32(star)%4u));
    var lightF: f32 = mix(1.77*leadF,1.19*midF,smoothstep(0.,0.092,ageF));
    var glowF: f32 = 0.31+0.88*exp(-3.07*max(0.,dustF));
    if (variant==2) {
      lightF *= 0.54;
      glowF = 0.19+2.125*exp(-6.31*max(0.,dustF-0.058*s.y));
    }
    power *= mix(lightF,glowF,smoothstep(0.,0.071,dustF));
    if (variant==3) {
      power *= 1.-step(0.49,s.z);
    }
  `,
};
