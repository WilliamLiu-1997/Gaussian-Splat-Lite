import { incandescent, scintillate } from "../engine/shaders/sparkle.js";

export default {
  variants: ["闪星", "光波", "旋光", "迟闪"],
  stars: 680,
  drag: 1.37,
  gravity: 1.46,
  life: 3.42,
  trail: 0.59,
  firelight({ variant }, t) {
    if (variant !== 3) return;
    return { gain: 0.06 + 0.94 * Math.min(1, Math.max(0, (t - 0.71) / 0.62)) };
  },
  shape: `
    speed *= 0.8 + 0.28*s.y;
    paint = mix(secondary,primary,step(0.28,s.z)); ash=paint;
    // White flashes cool almost to black before the next ignition.
    // Independent embers should not turn the gaps into a solid halo.
    tip *= 1.29; filament *= 0.36;
    strand *= 0.62;
    if (variant==1) { speed = 0.98; strand *= 0.44; }
    if (variant==2) { dir = normalize(vec3f(dir.xy,0.76*dir.z)); strand *= 1.21; }
    if (variant==3) { speed *= 0.96; delay += 0.11*id; }
  `,
  burn: `
    var clockStar: f32 = q*(1.72+1.45*s.x)+id;
    var startTime: f32 = 0.39+0.34*s.z;
    if(variant==1) { clockStar = q*(1.29+0.14*s.x)+1.41*dir.y+0.28*s.z; }
    if(variant==2) { clockStar = q*1.23+atan2(dir.y,dir.x)*0.63662+0.54*h+0.32*id; }
    if(variant==3) {
      // An avalanche of delayed silver points breaking out of a dark shell.
      startTime = 0.79+0.16*dir.y+0.41*s.x+0.17*id;
      clockStar = (q-startTime)*(1.54+1.14*s.z);
      tint = mix(tint,vec3f(0.79,0.91,1.),smoothstep(1.21,2.4,q));
      power *= 0.028+0.972*smoothstep(startTime-0.08,startTime+0.065,q);
    }
    // Shell-wide waves disperse into isolated flashes as the stars fall.
    clockStar += (0.37*s.z-0.19)*smoothstep(1.4,2.85,q);
    ${scintillate("clockStar", 0.44)}
    var light: f32 = smoothstep(startTime-0.27,startTime+0.061,q);
    power *= mix(0.83,0.009+(2.19+0.62*s.y)*glow,light);
    ${incandescent("light")}
  `,
};
