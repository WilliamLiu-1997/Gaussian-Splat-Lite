import { colourChange } from "../engine/shaders/sparkle.js";

const cobalt = colourChange(0.37, 0.95, 0.34);

// Nishiki kamuro — glitter drifts off the dense long golden filaments.
export default {
  variants: ["锦冠", "锦帘", "金束", "锦簇"],
  stars: 394,
  drag: 0.96,
  gravity: 1.8,
  life: 4.08,
  trail: 2.88,
  firelight({ variant, inks: [main] }, t) {
    if (variant !== 0 || main[2] - main[0] <= 0.5) return;
    return cobalt.light([1, 0.54, 0.13], [0.009, 0.115, 1], t);
  },
  shape: `
    speed *= 0.89 + 0.14*s.z;
    ash = mix(copper,honey,0.26*s.y);
    paint = mix(primary,honey,s.x * 0.53);
    scatter *= 0.83;
    drag *= 0.91+0.15*s.z;
    glitter = 1.85;
    tip *= 0.84;
    if (id<0.175) {
      speed *= 0.53; paint = secondary; ash = secondary * 0.48;
      strand = 0.56; tip *= 1.3; life *= 0.66;
    }
    if (variant==1) {
      var plumeB: f32 = 0.83*h+0.03;
      var spreadB: f32 = sqrt(1.-plumeB*plumeB);
      dir = vec3f(spreadB*sin(angle),0.25+0.56*plumeB,spreadB*cos(angle));
      speed *= 0.76+0.31*s.y;
      gravity *= 1.23+0.39*s.z; strand *= 1.28;
    }
    if (variant==2 && id>0.175) {
      var rib: f32 = floor(star/20.)*2.39996+noiseKey;
      dir = normalize(vec3f(cos(rib),sin(rib),0.91*sin(rib*5.))+(s-0.5)*0.093);
    }
  `,
  motion: `
    if (variant==3 && id>0.175) {
      var split: vec3f = (s-0.5)*0.18+(u-0.5)*0.09*smoothstep(0.,0.42,dt);
      pos += split*radius*smoothstep(1.04,1.96,q+coast-0.26*id);
      glitter *= 2.1;
    }
  `,
  burn: `
    if(id>0.175) { tint = mix(tint,heart,smoothstep(0.57,0.79,phase)*hot*0.83); }
    if (variant==0 && primary.b-primary.r>0.5) {
      // A gold shell with cold tips. Individual pellets turn from gold
      // to cobalt, then only a few of them break into silver. Detached
      // gold grains cool independently of their parent's change of ink.
      var blueB: f32 = smoothstep(0.56,0.76,q+0.17*(s.x-0.5));
      var fleckB: f32 = smoothstep(1.1,1.41,q+0.38*s.z)*step(0.79,s.y);
      var beadB: vec3f = mix(vec3f(0.009,0.115,1.),heart,fleckB);
      if (id<0.175) { beadB = mix(secondary,heart,step(0.59,s.z)); }
      tint = mix(honey,beadB,${cobalt.shader("q")});
      if (lane<1.5) {
        size *= 1.+0.32*blueB;
        power *= 1.+0.37*blueB;
      } else {
        tint = mix(ash,tint,exp(-dt*6.4));
        power *= 1.-0.79*blueB;
      }
    }
  `,
};
