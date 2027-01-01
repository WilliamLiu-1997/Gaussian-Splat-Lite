// Each star takes one independent course after a quiet coast. The impulse
// rises from zero and fades out without a discontinuity in position or speed.
export default {
  variants: ["四散飞梭", "折返流光", "俯冲流矢", "双翼冲天"],
  stars: 166,
  drag: 1.94,
  gravity: 1.27,
  life: 2.63,
  trail: 0.56,
  shape: `
    speed = 0.34+0.24*s.y;
    if (variant==1) {
      speed = 0.71+0.21*s.x;
    }
    if (variant==2) { dir.y = 0.43+0.46*dir.y; speed = 0.74; }
    if (variant==3) { dir.y *= 0.36; delay += 0.21*abs(dir.x)+0.17*s.x; }
    tip = 1.38;
    scatter = 0.44;
    paint = mix(honey,primary,0.56); ash = copper;
  `,
  motion: `
    var dart: f32 = max(0.,q-0.45-0.42*s.z);
    var course: vec3f = vec3f(cos(6.28*id),sin(6.28*id),1.8*(s.x-0.5));
    course = 0.91*normalize(course+0.47*dir);
    if (variant==1) {
      course = vec3f(-dir.x-0.63*dir.y,0.36*dir.x-0.76*dir.y,0.57*h)*1.62;
    }
    if (variant==2) { course = vec3f(0.52*course.x,-1.05-0.55*s.x,0.53*course.z); }
    if (variant==3) { course = vec3f(0.46*dir.x+0.19*sign(dir.x),0.49+0.73*s.y,0.42*h); }
    var jet: f32 = exp(-3.62*dart);
    var reach: vec3f = course*radius*(0.46+0.13*s.y);
    var kick: vec3f = reach*(7.24*jet*(1.-jet));
    pos += reach*(1.-jet)*(1.-jet)+kick*coast;
    dir = dir*radialSpeed+kick;
    radialSpeed = 1.;
    paint = mix(paint,mix(secondary,heart,step(0.43,s.x)),smoothstep(0.,0.13,dart));
    ash = mix(copper,paint,0.67);
  `,
  burn: `
    power *= 0.078+1.09*smoothstep(0.43,0.53,q-0.42*s.z);
  `,
};
