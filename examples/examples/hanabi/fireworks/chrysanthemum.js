import { colourChange, ringFinish } from "../engine/shaders/sparkle.js";

const rim = colourChange(1.41, 1.99, 0.24);
const pistil = colourChange(0.96, 1.38, 0.14);
const chaseOffset = 0.34;

// Omagari 2020 no. 4. Three inner fires and an outer guard. Sample an
// complete sphere in each band, with one shared burn clock per layer.
export default {
  variants: ["三重芯", "银引橙梢", "追芯菊", "霓彩长引"],
  stars: 840,
  drag: 1.24,
  gravity: 1.03,
  life: 2.95,
  trail: 1.73,
  firelight({ variant, inks: [outer, , core] }, age) {
    const elapsed = variant === 2 ? age - chaseOffset : age;
    if (variant === 1)
      return rim.light([0.86, 0.94, 1], [1, 0.21, 0.02], elapsed);
    return rim.light(variant === 3 ? [0.26, 0.57, 0.94] : outer, core, elapsed);
  },
  shape: `
    var bandK: f32 = step(56.,star)+step(184.,star)+step(408.,star);
    var zK: f32 = (star+0.5)/28.-1.;
    if (bandK==1.) { zK=(star-55.5)/64.-1.; }
    if (bandK==2.) { zK=(star-183.5)/112.-1.; }
    if (bandK==3.) { zK=(star-407.5)/216.-1.; }
    dir=normalize(vec3f(sqrt(1.-zK*zK)*vec2f(cos(angle),sin(angle)),zK)+(s-0.5)*0.041);
    speed = (0.183+0.213*bandK+0.178*step(3.,bandK))*(0.985+0.03*s.x);
    if (variant==2) { delay+=0.27*bandK; }
    var finishK: f32 = model.w;
    if (variant==2) { finishK -= 0.084*(3.-bandK); }
    ${ringFinish("finishK", 0.62)}
    scatter*=0.52;
    paint=mix(vec3f(1.,0.84,0.56),heart,step(1.,bandK));
    if (bandK==2.) { paint=secondary; }
    if (bandK==3.) {
      paint=primary;
      if(variant==1) { paint=vec3f(0.86,0.94,1.); }
      if(variant==3) {
        paint=mix(vec3f(0.03,0.91,0.87),vec3f(0.58,0.09,1.),step(0.42,s.y));
        strand*=1.34; glitter*=1.63;
      }
    }
    ash=mix(copper,paint,0.74);
    strand*=0.38+0.22*bandK;
    filament*=0.29+0.226*bandK;
  `,
  burn: `
    if (star>=408.) {
      var elapsedK: f32 = q+delay;
      if (variant==2) { elapsedK -= ${chaseOffset}; }
      var shiftK: f32 = ${rim.shader("elapsedK")};
      var endK: vec3f = heart;
      if(variant==1) { endK=vec3f(1.,0.21,0.02); }
      tint=mix(tint,endK*(0.64+0.36*hot),shiftK);
    } else if (variant==0 || variant==2) {
      // Work outwards through the pistils. The travelling stars own the
      // colour transition, so earlier grains keep their old hue.
      var stepK: f32 = step(56.,star)+step(184.,star);
      var waveK: f32 = q+delay-0.17*stepK;
      var nextK: vec3f = mix(mix(heart,secondary,step(1.,stepK)),primary,step(2.,stepK));
      tint = mix(tint,nextK,${pistil.shader("waveK")}*(0.52+0.48*hot));
    }
  `,
};
