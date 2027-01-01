// Opposing silver jets on each moving star. The nozzles turn, while each
// detached spark continues in the direction the nozzle faced at release.
export default {
  variants: ["银梭散舞", "斜环飞银", "垂旋银雨", "双层旋翼"],
  stars: 128,
  drag: 1.36,
  gravity: 1.51,
  life: 2.86,
  trail: 0.49,
  shape: `
    var pair: f32 = floor(star*0.5);
    var az: f32 = 2.399963*pair+noiseKey;
    var z: f32 = (pair+0.5)/32.-1.;
    s.x = fract(0.75488*pair+0.016*noiseKey);
    s.z = fract(0.56984*pair+0.091*noiseKey);
    dir = vec3f(sqrt(1.-z*z)*vec2f(cos(az),sin(az)),z);
    speed = 0.54+0.36*s.x;
    delay = 0.16*s.z;
    if (variant==1) {
      // Both jets stay attached to their star on the slightly uneven ring.
      dir = vec3f(cos(az),0.48*sin(az)+0.34*cos(az),0.77*sin(az)+0.062*(s.z-0.5));
      speed = 0.72+0.19*s.z;
    }
    if (variant==2) {
      dir = vec3f((0.51+0.24*s.z)*cos(az),0.23+0.72*z,0.60*sin(az));
      gravity *= 1.71;
      delay += 0.37*(1.-z);
    }
    if (variant==3) {
      dir.y += 0.31*sign(z);
      speed = 0.62+0.36*s.z;
      delay += 0.46*step(0.,z);
    }
    life = model.w*(0.81+0.27*s.x);
    paint = mix(primary,heart,s.x);
    ash = mix(secondary,vec3f(0.86,0.94,1.),0.81);
    scatter = 0.49; glitter = 1.32; filament = 1.48;
  `,
  motion: `
    var spin: f32 = 6.28*s.x+(17.+21.*s.z)*(1.-exp(-0.91*q));
    var pole: vec3f = normalize(vec3f(-dir.y,dir.x,0.));
    var jet: vec3f = pole*cos(spin)+cross(normalize(dir),pole)*sin(spin);
    var side: f32 = 2.*f32(u32(star)%2u)-1.;
    pos += side*jet*radius*coast*(1.16+0.37*u.y)*smoothstep(0.05,0.39,q-0.29*s.x);
  `,
  burn: `
    if (lane<1.5) { power *= 0.51; }
    else { power *= 0.08+0.98*smoothstep(0.05,0.39,q-0.29*s.x); }
  `,
};
