import { colourChange, ringFinish } from "../engine/shaders/sparkle.js";

const pearl = colourChange(1.25, 1.81, 0.28);
const triple = colourChange(1.21, 1.77, 0.22);

// Bright pearls without persistent charcoal tails, plus a contrasting pistil.
export default {
  variants: ["牡丹", "染分牡丹", "三重牡丹", "珠帘"],
  stars: 234,
  drag: 1.52,
  gravity: 1.1,
  life: 2.25,
  trail: 0.31,
  firelight({ variant, inks: [outer, , core] }, age) {
    if (variant === 2) return triple.light(outer, core, age);
    if (variant === 0) return pearl.light(outer, core, age);
    if (variant === 3) return pearl.light(outer, core, age - 0.46);
  },
  shape: `
    // The pearl curtain keeps its top-to-bottom sequence.
    if (variant!=3) { ${ringFinish("model.w", 0.76)} }
    speed = 0.984+0.032*s.x;
    if (id < 0.18) { speed *= 0.46; paint = secondary; }
    if (variant==1 && id>=0.18) {
      paint = mix(primary,secondary,step(0.,dir.x+0.36*dir.y));
    }
    if (variant==2) {
      var shell: f32 = step(0.09,id)+step(0.36,id);
      speed = 0.316+0.336*shell+0.024*s.y;
      paint = mix(mix(heart,secondary,step(1.,shell)),primary,step(2.,shell));
    }
    if (variant==3) {
      dir = vec3f(cos(angle),h*0.68,sin(angle));
      delay = 0.46*(1.-h); life = model.w; fadeStart = 0.86; gravity *= 1.45; speed = 0.77;
    }
    ash = paint;
    tip *= 1.37;
    filament = 0.;
  `,
  burn: `
    if (variant==2) {
      // The three layers change in succession, keeping their contrast.
      var ringP: f32 = step(0.09,id)+step(0.36,id);
      var colourP: vec3f = mix(mix(secondary,primary,step(1.,ringP)),heart,step(2.,ringP));
      var chaseP: f32 = q+delay+0.17*(2.-ringP);
      tint = mix(tint,colourP,${triple.shader("chaseP")});
    } else if (variant!=1) {
      // Keep the curtain's local delay. The smaller pistil warms first.
      var turnP: f32 = q+0.09*(1.-step(0.18,id));
      tint = mix(tint,heart,${pearl.shader("turnP")});
    }
  `,
};
