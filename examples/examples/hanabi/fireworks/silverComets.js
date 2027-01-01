// Three differently coloured cores behind 96 silver comets. Each comet opens
// tangentially in flight, carrying its own velocity into a shower of sparks.
const split = "q - (0.76 + 0.43*s.z - 0.19*dir.y)";
export default {
  variants: ["三重芯锦先蓝银乱"],
  stars: 1200,
  drag: 1.37,
  gravity: 1.24,
  life: 3.07,
  trail: 0.91,
  shape: `
    if(star<432.) {
      var deep: f32 = 1.-(star+0.5)/216.;
      dir = vec3f(vec2f(cos(angle),sin(angle))*sqrt(1.-deep*deep),deep);
      speed = (0.19+0.19*step(0.15,id)+0.19*step(0.47,id))*(0.987+0.026*s.x);
      strand *= 0.39;
      paint = mix(mix(honey,secondary,step(0.15,id)),primary,step(0.47,id)); ash = 0.51*paint;
      tip *= 1.38; filament *= 0.29;
      life = 2.56+0.075*s.z; fadeStart=0.86;
    } else {
      var carrierS: f32 = floor((star-432.)/8.);
      var azS: f32 = 2.399963*carrierS+noiseKey;
      var highS: f32 = (carrierS+0.5)/48.-1.;
      var rimS: f32 = sqrt(1.-highS*highS);
      dir = vec3f(cos(azS)*rimS,highS,sin(azS)*rimS);
      s.x = fract(0.7548777*carrierS+0.17);
      s.z = fract(0.5698403*carrierS+0.07*noiseKey);
      speed = 0.947+0.046*s.x; delay = 0.019*s.z;
      paint = honey; ash = mix(copper,honey,0.58);
      life = 2.49+0.62*s.y;
      scatter *= 0.65;
    }
  `,
  motion: `
    if(star>=432.) {
      var ageS: f32 = max(0.,${split});
      var tangentS: vec3f = normalize(vec3f(-dir.z,0.,dir.x));
      var bitangentS: vec3f = cross(dir,tangentS);
      var turnS: f32 = 0.785398*f32(u32(star)%8u)+6.283185*s.x+0.45*(s.y-0.5);
      var brakeS: f32 = exp(-2.25*ageS);
      var throwS: f32 = 1.-brakeS+2.25*brakeS*coast*smoothstep(0.,0.045,ageS);
      var sprayS: vec3f = tangentS*cos(turnS)+bitangentS*sin(turnS);
      pos += radius*throwS*(sprayS*(0.048+0.079*s.y)+dir*(0.06+0.12*id));
      paint = mix(honey,mix(heart,primary,step(0.51,id)),smoothstep(0.,0.16,ageS));
      ash = mix(ash,paint,smoothstep(0.073,0.21,ageS));
      tip *= 1.34-0.39*smoothstep(0.,0.21,ageS);
    }
  `,
  burn: `
    if (star>=432.) {
      var openedS: f32 = smoothstep(0.,0.13,${split});
      var firstS: f32 = 1.-step(0.5,f32(u32(star)%8u));
      power *= mix(firstS*1.64,0.89,openedS);
    } else {
      power *= 0.11+1.33*smoothstep(0.32,0.76,q);
    }
  `,
};
