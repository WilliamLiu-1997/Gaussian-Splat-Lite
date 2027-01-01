// Two overlapping volleys traced by narrow, opposing comets.
export default {
  variants: ["交叉齐射", "织锦", "双向追逐", "叠浪"],
  ground: true,
  stars: 135,
  drag: 0.56,
  gravity: 2.72,
  life: 2.57,
  trail: 1.4,
  shape: `
    var jet: f32 = floor(star/15.);
    var side: f32 = f32(u32(jet)%2u)*2.-1.;
    var a: f32 = side * (0.28+0.07*jet) + (s.y-0.5)*0.021;
    delay = 0.145*jet + s.z*0.09;
    speed = 1.74 + 0.17*s.x;
    if (variant==1) {
      base.x -= side*radius*0.26;
      a = side*(0.34+0.09*floor(jet*0.5)); delay *= 0.27;
    }
    if (variant==2) {
      a = side*0.74-0.095*(jet-4.);
      delay = floor(jet*0.5)*0.35+0.11*side+0.12;
    }
    if (variant==3) {
      a = side*(0.59+0.16*sin(jet*1.72)); speed *= 0.69+0.11*floor(jet/3.);
      delay = floor(jet/3.)*0.64+s.z*0.08;
    }
    // Opposing tubes pass in separate planes, visible from either bank.
    var fuseC: f32 = fract(jet*0.61803+noiseKey*0.131);
    a += 0.022*(s.x-0.5)+0.032*(fuseC-0.5);
    dir = vec3f(sin(a),cos(a),side*(0.068+0.073*fuseC)+0.039*(s.z-0.5));
    delay += 0.055*fuseC;
    speed *= 0.95+0.106*fuseC;
    gravity *= 1.25;
    life *= 0.82+0.245*fuseC;
    paint = mix(secondary,primary,step(0.,side));
    ash = mix(copper,paint,0.4); filament *= 0.62; scatter *= 0.83; glitter *= 1.37;
  `,
};
