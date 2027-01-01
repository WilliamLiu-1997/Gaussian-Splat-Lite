import { ringFinish } from "../engine/shaders/sparkle.js";

// Sakiwake peonies. The moving boundaries pass through a three-dimensional sphere.
export default {
  variants: ["双色斜分牡丹", "四分染牡丹", "薄彩混染", "流转三色带"],
  stars: 426,
  drag: 1.54,
  gravity: 0.95,
  life: 2.53,
  trail: 0.37,
  shape: `
    ${ringFinish("model.w", 0.73)}
    var lineB: f32 = 0.83*dir.x+0.55*dir.y;
    if (variant==1) { lineB *= 0.83*dir.y-0.55*dir.x; }
    if (variant==2) { lineB = dir.z+0.55*dir.x+0.48*sin(dir.y*4.6)+0.23*(s.z-0.5); }
    paint = mix(primary,secondary,step(0.,lineB));
    if (variant==2) {
      paint = mix(mix(paint,heart,1.-smoothstep(0.19,0.46,abs(lineB))),vec3f(1.),0.14);
    }
    ash = paint;
    speed = 0.986+0.028*s.y;
    filament = 0.; tip *= 1.35;
  `,
  burn: `
    if (variant==3) {
      // Let the third colour fill the moving boundary on both sides.
      var band: f32 = sin(dir.y*9.+0.91*dir.x+1.78*(q+delay)+0.18*(s.z-0.5));
      tint = mix(heart,mix(primary,secondary,step(0.,band)),smoothstep(0.04,0.76,abs(band)));
    }
    if (variant==0) { tint = mix(tint,heart,smoothstep(0.45,0.62,phase+0.18*dir.y)); }
    if (variant==1) { power *= 0.9+0.1*cos(6.5*q+0.14*s.z); }
  `,
};
