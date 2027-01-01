// Bunpo: paired jets from neighbouring charges cross the empty space between them.
const jetAge = "q-(0.35+0.36*s.z)";
export default {
  variants: ["交错分砲", "雪绫双剪", "向心穿梭", "斜风织梭"],
  stars: 216,
  drag: 1.93,
  gravity: 1.22,
  life: 2.65,
  trail: 0.92,
  shape: `
    var pack: f32 = floor(star/18.);
    var turn: f32 = pack*2.399963+noiseKey;
    var z: f32 = (pack+0.5)/6.-1.;
    s.x = fract(0.754878*pack+0.013*noiseKey);
    s.z = fract(0.56984*pack+0.081*noiseKey);
    dir = vec3f(sqrt(1.-z*z)*vec2f(cos(turn),sin(turn)),z);
    if (variant==1) { dir = vec3f(cos(turn),0.39*z,sin(turn)); }
    if (variant==3) { dir = vec3f(z*1.32,0.72*cos(turn),0.63*sin(turn)); }
    speed = 0.41+0.22*s.x;
    delay = 0.015*s.x;
    paint = honey;
  `,
  motion: `
    var travel: f32 = ${jetAge};
    if (travel>0.) {
      var side: f32 = 2.*f32(u32(star)%2u)-1.;
      var axis: vec3f = normalize(vec3f(-dir.y,dir.x,0.));
      var aim: vec3f = axis*side*0.73+cross(dir,axis)*(0.38-id*0.76);
      if (variant==1) { aim = vec3f(-1.06*dir.x,0.67*side,-1.06*dir.z); }
      if (variant==2) { aim = -1.27*dir+axis*side*(0.12+0.19*s.x); }
      if (variant==3) { aim = vec3f(-1.16*dir.x,side*(0.32+0.26*s.x),0.43*side); }
      aim += (vec3f(id,s.y,fract(0.754*star))-0.5)*0.23;
      var jet: f32 = exp(-2.08*travel);
      pos += aim*radius*(0.79+0.31*s.y)*(1.-jet+2.08*jet*coast*smoothstep(0.,0.037,travel));
      paint = mix(primary,secondary,step(0.,side));
      ash = mix(paint,heart,0.27);
    }
  `,
  burn: `
    power *= mix(0.027,1.09,smoothstep(0.,0.079,${jetAge}));
  `,
};
