// Sydney-style fans. Twelve banks overlap at their tips, each pointing
// along the local normal to the arch. All ignition points stay on the rail.
export default {
  ground: true,
  stars: 176,
  drag: 0.74,
  gravity: 1.34,
  life: 2.26,
  trail: 1.43,
  variants: ["拱顶日芒", "桥心花束", "双层拱冠", "拱端反卷"],
  shape: `
    var axis: f32 = round(base.x/(span*0.978)+2.5)-2.5;
    var ray: f32 = floor(star/11.);
    var localX: f32 = (ray+0.5)/16.-0.5;
    var bank: f32 = axis+localX;
    var reach: f32 = abs(bank)/3.;
    var rake: f32 = bank*0.233;
    var tier: f32 = f32(u32(ray)%2u);
    var fuseA: f32 = fract(0.754878*ray+0.031*noiseKey);
    speed = 1.1;
    if (variant==0) {
      var halfA: f32 = floor(ray/8.);
      var fanA: f32 = (ray-8.*halfA-3.5)/3.5;
      bank = axis+0.48*(halfA-0.5)+0.029*fanA;
      rake = 0.173*bank+0.69*fanA;
      delay = 0.54*abs(bank)/3.+0.081*abs(fanA);
      speed = 1.19+0.13*abs(fanA);
      gravity *= 2.67;
    } else if (variant==1) {
      bank = axis+0.1*localX;
      rake = 1.32*localX+0.13*axis;
      delay = 0.71*abs(localX);
    } else if (variant==2) {
      rake += (tier-0.5)*0.16;
      speed = 0.74+0.62*tier;
      delay = 0.83*(1.-tier);
    } else if (variant==3) {
      rake *= -1.11;
      delay = 1.31*(1.-reach);
      speed += reach*0.62;
    }
    base.x = bank*span;
    rake += 0.038*(fuseA-0.5);
    dir = vec3f(sin(rake),cos(rake),0.18*(fuseA-0.5)) + (s-0.5)*0.026;
    delay += 0.049*fuseA+0.023*s.x;
    speed += 0.082*(fuseA-0.36)+0.08*s.z;
    life *= 0.88+0.22*fuseA;
    // The envelope of rising tips draws the arch above a level firing line.
    dir.y += (5.1+11.3*(1.-bank*bank/9.))/(radius*speed);
    paint = mix(primary,secondary,tier); ash = mix(paint,copper,0.48);
    tip = 0.87; scatter = 0.81; filament = 0.89;
  `,
  burn: `
    // On the turn the white tips die before the last falling grains.
    var spentA: f32 = smoothstep(0.56,0.93,phase);
    tint = mix(tint,honey,0.59*spentA);
    if (lane>1.5) { power *= mix(1.,0.21+2.7*step(0.74,u.x),spentA); }
  `,
};
