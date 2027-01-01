import { ringFinish } from "../engine/shaders/sparkle.js";

// Time-shifted henka-giku. The colour boundary travels over a three-dimensional
// shell; earlier parts of the same radial streak retain their original ink.
export default {
  variants: ["天地换芯菊", "对开绞菊", "千筋带菊", "斜向追染菊"],
  stars: 846,
  drag: 1.16,
  gravity: 0.9,
  life: 3.28,
  trail: 1.61,
  shape: `
    speed = 0.985+0.032*s.x;
    ${ringFinish("model.w", 0.65)}
    scatter = 0.52;
    if (variant==0 && id<0.21) { speed *= 0.47; strand *= 0.61; }
    if (variant==1) { strand *= 1.16; }
    if (variant==2) { filament *= 0.84; }
    if (variant==3) {
      speed *= 0.95+0.09*s.z;
      strand *= 0.77;
    }
  `,
  motion: `
    var path: f32 = 0.5-0.46*dir.y;
    if (variant==0 && id<0.21) { path = 1.-path; }
    if (variant==1) { path = abs(0.88*dir.x+0.47*dir.y); }
    if (variant==2) { path = floor((1.-abs(dir.y))*7.)/6.; }
    if (variant==3) { path = 0.5+0.48*dot(dir,vec3f(0.72,-0.54,0.43)); }
    var localAge: f32 = q-0.87*path-0.09*(s.z-0.5);
    var tone: vec3f = mix(primary,secondary,smoothstep(0.32,0.84,localAge));
    paint = mix(tone,heart,smoothstep(1.14,1.70,localAge));
    ash = mix(copper,paint,0.83*smoothstep(0.18,0.4,q));
  `,
};
