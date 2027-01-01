import { sparkle } from "../engine/shaders/sparkle.js";
// Soft, loose points of light flutter down after a quick opening burst.
export default {
  variants: ["落叶", "长枝叶雨", "双翼飘落", "闪光飘雪"],
  stars: 560,
  drag: 1.89,
  gravity: 1.96,
  life: 4.06,
  trail: 0.43,
  shape: `
    speed *= 0.66+0.31*s.y;
    dir.y = 0.21+0.49*dir.y;
    gravity *= 0.67+0.62*s.x;
    paint = mix(primary,secondary,step(0.34,s.x));
    ash = paint;
    if(variant==1){ strand *= 3.1; dir.x *= 0.72; }
    if(variant==2){ dir.y += 0.56*abs(dir.x); }
    if(variant==3){ delay += s.x*0.47; dir.y *= 1.64; }
  `,
  motion: `
    var waveF: f32 = (q+coast)*(2.1+2.3*s.y)+star;
    var swayF: f32 = smoothstep(0.28,1.92,q)*(0.43+0.77*id);
    pos += swayF*vec3f(sin(waveF),0.19*sin(2.*waveF),0.63*cos(waveF));
  `,
  burn: `
    power *= 0.69+0.26*sin(star+q*(4.1+2.6*s.y));
    if(variant==3){
      ${sparkle("q*(1.22+0.89*s.y)+id", 0.74)}
      power *= 0.16+1.56*glow;
    }
  `,
};
