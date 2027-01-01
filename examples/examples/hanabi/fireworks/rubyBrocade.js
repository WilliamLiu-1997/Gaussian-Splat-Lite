import { sparkle } from "../engine/shaders/sparkle.js";

// Two breaks in the light along each spoke. The stars keep coasting through
// the dark intervals, leaving a fine band of red beyond a warm gold core.
export default {
  variants: ["金断锦红闪"],
  stars: 1136,
  drag: 1.93,
  gravity: 0.99,
  life: 2.26,
  trail: 0.82,
  shape: `
    if (id<0.225) {
      speed *= 0.32+0.15*s.x;
      paint = secondary; ash = copper;
      delay += 0.31*s.z;
      tip *= 1.12;
      strand *= 1.18;
    } else {
      speed = 0.93+0.096*s.x;
      paint = primary; ash = honey;
      scatter *= 0.47;
      strand *= 1.26;
      filament *= 1.24;
      tip *= 1.29;
      life = 1.82+0.37*s.z;
    }
  `,
  burn: `
    if (id>=0.225) {
      var fuseR: f32 = q+0.098*dir.y+0.089*(s.z-0.5);
      var coalR: f32 = 1.-smoothstep(0.26,0.39,fuseR);
      var goldR: f32 = smoothstep(0.44,0.52,fuseR)*(1.-smoothstep(0.645,0.754,fuseR));
      var rubyR: f32 = smoothstep(0.84,1.01,fuseR-0.093*s.y);
      ${sparkle("q*(2.04+1.3*s.z)+id", 0.49)}
      // Hot red flecks are carried past the second gold break.
      power *= mix(1.,0.21+1.95*glow,rubyR);
      var edgeR: vec3f = mix(primary,heart,0.18*glow*hot);
      tint = mix(mix(copper,secondary,hot),edgeR,rubyR);
      power *= 0.013+0.76*coalR+1.11*goldR+1.27*rubyR;
    } else {
      power *= 0.19+0.91*smoothstep(0.37,0.85,q);
    }
  `,
};
