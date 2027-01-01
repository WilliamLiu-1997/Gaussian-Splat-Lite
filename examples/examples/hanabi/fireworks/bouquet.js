import { sparkle } from "../engine/shaders/sparkle.js";
// Each of three quiet carriers opens into eighty short-lived stars.
// Hold the fuse and handoff constant within each group, including in depth.
export default {
  ground: true,
  stars: 240,
  drag: 1.61,
  gravity: 3.65,
  life: 1.49,
  trail: 0.79,
  variants: ["三枝花束", "垂穗流金", "双向分束", "碎星迎春"],
  shape: `
    var pod: f32 = floor(star/80.);
    var branch: f32 = pod-1.;
    var centre: f32 = 1.-abs(branch);
    var axis: f32 = round(base.x/(span*0.978)+2.5)-2.5;
    var seed: f32 = fract(noiseKey*0.0137+0.75488*pod);
    var width: f32 = min(1.,span/25.);
    var top: f32 = 16.+6.*centre;
    var lean: f32 = 7.7*branch;
    var az: f32 = 2.39996*star+noiseKey;
    var rim: f32 = sqrt(s.x);
    var petal: vec3f = vec3f(cos(az)*rim,1.55-0.86*s.x,sin(az)*rim)*8.6;
    delay = 0.18*(abs(axis)-0.5)+0.31*centre;
    paint = mix(primary,secondary,centre);
    if (variant==1) {
      // A descending fringe unfurls from a trio of higher, rising tips.
      top = 27.+2.5*branch;
      lean = 6.3*branch;
      petal = vec3f(6.3*cos(az),3.5-7.3*s.x,5.8*sin(az));
      delay = 0.14*(axis+2.5)+0.175*pod;
      strand *= 1.48; glitter = 1.85;
      paint = mix(primary,honey,0.52);
    } else if (variant==2) {
      var fork: f32 = 2.*step(0.5,s.y)-1.;
      top = 19.+4.6*centre;
      lean = 7.9*branch;
      petal = vec3f(fork*(4.6+2.9*s.z)+1.8*cos(az),9.8-6.7*s.z,3.8*sin(az));
      paint = mix(primary,secondary,step(0.,fork));
      delay = (2.5-abs(axis))*0.23+0.38*(1.-centre);
    } else if (variant==3) {
      // The scattered outer stars twinkle after the centre burns out.
      top = 13.5+6.1*pod;
      lean = 5.2*branch*sign(axis);
      petal = vec3f(8.5*cos(az)*rim,7.7-12.8*s.x,7.3*sin(az)*rim);
      delay = 0.37*pod+0.18*(abs(axis)-0.5);
      paint = mix(primary,heart,step(0.5,s.y));
      strand *= 0.54; glitter = 2.1;
    }
    top += 2.6*(seed-0.5);
    lean += 1.4*(seed-0.5);
    life *= 0.81+0.25*s.x;
    delay += 0.09*seed;
    flight = 0.46+0.016*top;
    handoff = vec3f(lean*width,top,3.6*(seed-0.5)-3.7*centre);
    arrival = vec3f(0.54*handoff.x,4.6,0.62*handoff.z);
    liftGain = 0.056;
    // All children inherit what remains of the parent's upward momentum.
    dir = arrival/drag + petal*vec3f(width,1.,0.94)*(0.63+0.53*id);
    gravity *= 1.22;
    speed = 1./radius;
    ash = mix(copper,paint,0.54);
    filament = 0.63; tip = 0.86; scatter = 0.78;
  `,
  burn: `
    power *= (0.09+0.62*smoothstep(0.,0.09,q))*(0.82+0.29*s.x);
    if (variant==3) {
      ${sparkle("q*(2.15+0.93*s.x)+s.y", 0.63)}
      power *= mix(1.,0.09+1.84*glow,smoothstep(0.22,0.61,q));
    }
  `,
};
