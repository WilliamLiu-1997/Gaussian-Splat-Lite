import { sparkle } from "../engine/shaders/sparkle.js";

// A round guard of long charcoal rays surrounds three changing inner fires.
// The sparks brighten in a moving band; the guard is the last to go out.
export default {
  variants: ["三芯流彩亮片菊", "交襟珠光菊", "簇心宝石菊", "流苏绕芯菊"],
  stars: 1320,
  drag: 1.24,
  gravity: 0.87,
  life: 3.52,
  trail: 1.31,
  shape: `
    var rim: f32 = step(0.56,id);
    var rankS: f32 = step(0.071,id)+step(0.24,id);
    speed = mix(0.218+0.241*rankS,0.976,rim);
    paint = mix(mix(heart,secondary,step(0.5,rankS)),primary,step(1.5,rankS));
    paint = mix(paint,honey,rim);
    if (variant==1 && id<0.56 && id>=0.071) {
      var tilt: f32 = sign(id-0.315);
      dir = vec3f(0.838*cos(angle)-0.24*tilt*sin(angle),
        0.545*tilt*cos(angle)+0.369*sin(angle),0.898*sin(angle));
      dir += (s-0.5)*0.086;
      speed = 0.708;
      paint = mix(primary,secondary,step(0.,tilt));
    }
    if (variant==2 && id<0.56) {
      var bud: f32 = f32(u32(star)%8u)*0.785398+0.13;
      dir = vec3f(cos(bud),sin(bud),0.34*sin(3.*bud))*0.51+dir*0.197;
      speed = 1.;
      paint = mix(heart,primary,step(0.,cos(4.*bud)));
    }
    if (variant==3 && id>=0.071 && id<0.56) {
      var braid: f32 = f32(u32(star)%9u)*0.698132+0.83*abs(h);
      dir = vec3f(sqrt(1.-h*h)*vec2f(cos(braid),sin(braid)),h)+(s-0.5)*0.073;
      speed = 0.694;
      paint = mix(primary,secondary,step(0.5,s.y));
    }
    speed *= 0.987+0.026*s.x;
    life = model.w*(0.935+0.022*s.z+0.058*rim);
    fadeStart = 0.85;
    coolingTail = (0.24+0.46*rim)*(0.72+0.46*s.y);
    strand *= mix(0.23,1.31,rim);
    filament *= mix(0.18,1.04,rim);
    scatter *= 0.48;
    tip *= 1.18-0.34*rim;
    ash = mix(paint,copper,0.82*rim);
  `,
  burn: `
    ${sparkle("q*(1.6+1.2*s.z)+id", 0.5)}
    var sweep: f32 = 0.53+1.16*length(dir)*speed;
    if (variant==1) { sweep = 1.18+0.58*dir.x*sign(id-0.315); }
    if (variant==2) { sweep = 1.12+0.71*dir.y; }
    if (variant==3) { sweep = 0.95+0.44*cos(atan2(dir.y,dir.x)-0.83*abs(h))+0.56*abs(h); }
    var lit: f32 = smoothstep(sweep-0.17,sweep+0.14,q);
    var late: vec3f = mix(secondary,heart,step(0.56,id));
    tint = mix(tint,late,smoothstep(sweep-0.29,sweep+0.26,q)*(0.59+0.37*hot));
    tint = mix(tint,vec3f(0.96,0.98,1.),0.55*lit*glow*hot);
    power *= mix(0.76,0.12+2.14*glow,lit);
    if (lane<1.5) { size *= 1.+0.32*lit*glow; }
  `,
};
