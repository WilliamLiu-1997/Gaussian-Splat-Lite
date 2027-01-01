import { drop } from "../engine/shaders/drop.js";
import {
  colourChange,
  ringFinish,
  scintillate,
} from "../engine/shaders/sparkle.js";

const lemon = colourChange(0.78, 1.34, 0.24);

// Four interpretations of entries 15, 3, 1 and 20 in the 94th Tsuchiura
// competition. Give successive spherical layers 1, 2, ... N shares of stars.
export default {
  variants: [
    "五重芯蓝引柠光",
    "八重芯萤火",
    "四重芯锦冠群声",
    "三重芯锦先红露",
  ],
  stars: 1536,
  drag: 1.44,
  gravity: 0.96,
  life: 3.24,
  trail: 1.01,
  firelight({ variant }, age) {
    if (variant === 0)
      return lemon.light([0.064, 0.067, 1], [1, 0.86, 0.066], age);
  },
  shape: `
    var layersC: f32 = 6.;
    if (variant==1) { layersC = 3.; }
    if (variant==2) { layersC = 5.; }
    if (variant==3) { layersC = 4.; }
    var bandC: f32 = floor(sqrt(0.25+spiral*layersC*(layersC+1.))+0.5);
    var zC: f32 = spiral*layersC*(layersC+1.)/bandC-bandC;
    dir = normalize(vec3f(sqrt(max(0.,1.-zC*zC))*vec2f(cos(angle),sin(angle)),zC)+(s-0.5)*0.042);
    var rimC: f32 = step(layersC-0.5,bandC);
    speed = (bandC/layersC)*(0.989+0.022*s.x);
    delay = 0.034*s.z;
    paint = mix(mix(heart,secondary,step(1.5,bandC)),primary,step(2.5,bandC));
    strand *= 0.22;
    filament *= 0.19;
    scatter *= 0.63;
    var finishC: f32 = 2.43+0.1*(bandC/layersC);
    tip *= 1.08;
    if (variant==0) {
      paint = vec3f(1.,0.79,0.033);
      if (bandC==2.) { paint = vec3f(0.036,0.27,1.); }
      if (bandC==3.) { paint = vec3f(1.,0.017,0.048); }
      if (bandC==4.) { paint = vec3f(0.08,1.,0.27); }
      if (bandC==5.) { paint = vec3f(0.59,0.052,1.); }
      if (rimC>0.) {
        paint = vec3f(0.064,0.067,1.);
        strand *= 6.17; filament *= 4.2;
      }
      delay += 0.018*(6.-bandC);
      ash = paint*0.84;
    } else if (variant==1) {
      speed *= 0.89+0.11*s.z;
      strand *= 0.61;
      delay += 0.11*s.x;
      life = model.w*(0.86+0.17*s.z);
      coolingTail = 0.21+0.24*s.y;
      gravity *= 1.39;
      ash = paint*0.64;
      tip *= 1.21;
    } else {
      ash = paint*0.68;
      if (rimC>0.) {
        gravity *= 1.76;
        strand *= 7.25;
        filament *= 6.41;
        glitter *= 1.31;
        life = model.w*(0.92+0.13*s.z);
        paint = mix(honey,vec3f(1.,0.81,0.48),0.71*s.y);
        ash = mix(copper,honey,0.47);
      }
    }
    if (variant==0 || (variant>=2 && rimC<0.5)) {
      ${ringFinish("finishC", 0.58)}
    } else {
      fadeStart = 0.86;
    }
  `,
  motion: `
    if (variant==2 && speed>0.9 && lane>1.5) {
      // The fine spray spreads only after leaving a spent gold star.
      pos += (u-0.5)*3.91*coast*smoothstep(1.54,2.03,q);
    }
    if (variant==3 && speed>0.9) {
      // Individual pearls of red light detach and descend at different rates.
      var dropAge: f32 = max(0.,q-(1.21+0.82*s.z));
      ${drop("dropAge", 1.47, "1.27+1.34*s.x", "coast")}
    }
  `,
  burn: `
    if (variant==0 && speed>0.9) {
      var lemonC: f32 = ${lemon.shader("q+delay")};
      var shineC: f32 = smoothstep(1.35,1.64,q+0.22*s.y);
      tint = mix(tint,vec3f(1.,0.86,0.066),lemonC);
      power *= 0.91+0.76*shineC;
      if(lane<1.5) { size *= 1.+0.26*shineC; }
    } else if (variant==1) {
      ${scintillate("q*(1.04+0.56*s.x)+id", 0.69)}
      power *= mix(0.53,0.063+1.87*glow,smoothstep(0.25,0.62,q));
      tint = mix(tint,vec3f(1.,0.92,0.54),0.23*glow);
    } else if (variant==2 && speed>0.9) {
      var rippleC: f32 = smoothstep(1.07,1.49,q-0.24*dir.y);
      var pulseC: f32 = 0.5+0.5*cos(7.34*q+4.31*dir.y+1.23*s.x+q*(s.z-0.5));
      power *= mix(0.71,0.073+1.68*pulseC*pulseC,rippleC);
      if (lane>1.5) {
        var embersC: f32 = smoothstep(1.74,2.14,q)*smoothstep(0.16,0.48,history);
        power *= mix(1.,0.09+5.9*step(0.84,u.y),embersC);
        tint = mix(tint,vec3f(0.83,0.91,1.),embersC);
      }
    } else if (variant==3 && speed>0.9) {
      var dewC: f32 = q-(1.21+0.82*s.z);
      var beadC: f32 = smoothstep(-0.045,0.075,dewC);
      var peakC: f32 = beadC*(1.-smoothstep(0.12,0.62,dewC));
      tint = mix(tint,vec3f(1.,0.008,0.024),beadC);
      power *= mix(0.78,0.26,beadC);
      if (lane<1.5) {
        power *= 1.+6.28*peakC;
        size *= 1.+0.71*peakC;
      }
    }
  `,
};
