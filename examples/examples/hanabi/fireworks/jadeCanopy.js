import { sparkle } from "../engine/shaders/sparkle.js";

// Heavy gold branches fall around a second, much shorter emerald break.
// Each branch has a different opening and terminal speed. Detached grains
// keep their gold light even when the moving star burns white at the tip.
export default {
  variants: ["翠芯金梢棕榈"],
  stars: 1216,
  drag: 1.22,
  gravity: 2.37,
  life: 3.69,
  trail: 2.35,
  shape: `
    if(star<400.) {
      var coreZ: f32 = (star+0.5)/200.-1.;
      dir = vec3f(vec2f(cos(angle),sin(angle))*sqrt(1.-coreZ*coreZ),coreZ);
      speed = 0.48+0.068*s.x;
      delay += 0.49+0.09*s.x;
      gravity *= 0.41;
      strand *= 0.21; filament *= 0.39;
      life = 1.63+0.48*s.z;
      paint = mix(secondary,heart,0.14*s.z);
      ash = secondary*0.75; tip *= 1.34;
    } else {
      var plumeJ: f32 = floor((star-400.)/24.);
      var azJ: f32 = plumeJ*2.399963+noiseKey;
      var heightJ: f32 = 1.-1.56*fract(0.56984*plumeJ+0.41);
      var widthJ: f32 = sqrt(1.-heightJ*heightJ);
      dir = vec3f(widthJ*cos(azJ),heightJ,widthJ*sin(azJ))+(s-0.5)*0.068;
      dir.y += 0.12;
      gravity *= 1.29-0.26*heightJ;
      speed = (0.83+0.25*fract(plumeJ*0.75488))*(0.968+0.078*s.z);
      paint = primary; ash = mix(copper,primary,0.48);
      filament *= 1.14; glitter *= 1.27;
      life = 2.77+0.75*s.x+0.38*heightJ;
      scatter *= 0.72;
    }
  `,
  burn: `
    if(star>=400.) {
      ${sparkle("q*(1.55+1.13*s.z)+id", 0.52)}
      var frostJ: f32 = smoothstep(1.18+0.48*s.x,2.08+0.48*s.x,q);
      tint = mix(tint,mix(heart,vec3f(1.,0.63,0.19),0.79),frostJ*hot);
      power *= mix(0.68,0.082+1.61*glow,frostJ);
    }
  `,
};
