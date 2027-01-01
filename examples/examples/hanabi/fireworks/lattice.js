// Long narrow paired comets cross neighbours to form open lacework.
export default {
  ground: true,
  stars: 168,
  drag: 0.54,
  gravity: 0.64,
  life: 2.56,
  trail: 2.14,
  variants: ["对射交叉", "双层菱网", "梭形编织", "飞燕双翼"],
  shape: `
    var axis: f32 = round(base.x/(span*0.978)+2.5)-2.5;
    var pair: f32 = floor(star/14.);
    var side: f32 = f32(u32(pair)%2u)*2.-1.;
    var rank: f32 = floor(pair/2.);
    var run: f32 = 0.97;
    var rise: f32 = 26.;
    base.x = (axis+(rank-2.5)*0.03)*span;
    delay = 0.24*rank;
    if (variant==1) {
      base.x = span*(axis+0.32*(f32(u32(rank)%3u)-1.));
      run = 0.67; rise = 22.+5.*step(3.,rank);
      delay = 0.8*step(3.,rank);
    } else if (variant==2) {
      base.x = span*(axis+side*(0.18+rank*0.042));
      run = -1.07; rise = 29.;
      delay = (5.-rank)*0.205;
    } else if (variant==3) {
      run = 0.17+0.168*rank;
      rise = 29.-2.47*rank;
      delay = rank*0.114;
    }
    var fuseL: f32 = fract(noiseKey*0.171+0.754878*pair);
    // Two staggered rows of crossing comets. As they slow, the tails
    // roll over under gravity instead of tracing a rigid diagonal.
    dir = vec3f(side*span*run,rise+1.9*(fuseL-0.5),side*(1.7+3.6*fuseL))/(radius*0.72);
    dir += (s-0.5)*0.023;
    gravity = 2.26+0.32*fuseL;
    speed = 0.957+0.064*s.z;
    delay += s.y*0.023+0.048*fuseL;
    life *= 0.86+0.20*fuseL;
    paint = mix(primary,secondary,step(0.,side)); ash = mix(paint,copper,0.23);
    scatter = 0.47; filament = 0.89; tip = 0.84;
  `,
  burn: `
    var lateL: f32 = smoothstep(0.64,0.94,phase);
    tint = mix(tint,honey,0.41*lateL);
    if (lane>1.5) { power *= 1.-lateL*step(0.45,u.x); }
  `,
};
