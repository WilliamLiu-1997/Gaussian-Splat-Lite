// Paired, self-turning gerbs. The lateral impulse builds after take-off,
// loses thrust, then coasts. Detached grains retain their release tangent.
export default {
  ground: true,
  stars: 144,
  drag: 0.91,
  gravity: 2.95,
  life: 2.37,
  trail: 1.25,
  variants: ["唐草双卷", "盘龙上升", "垂蔓对叶", "卷云接力"],
  shape: `
    var branch: f32 = floor(star/12.);
    var rank: f32 = floor(branch*0.5);
    var side: f32 = 1.-2.*f32(u32(branch)%2u);
    var axis: f32 = round(base.x/(span*0.978)+2.5)-2.5;
    var breadth: f32 = 6.+1.4*rank;
    var liftY: f32 = 42.-2.2*rank;
    delay = 0.144*rank+0.22*(abs(axis)-0.5);
    if (variant==1) {
      breadth = 1.7; liftY = 46.-rank;
      delay = 0.18*rank+0.07*abs(axis);
    } else if (variant==2) {
      breadth = 12.-1.2*rank; liftY = 33.+2.1*rank;
      delay = 0.18*rank;
    } else if (variant==3) {
      breadth = 6.5; liftY = 32.+1.9*rank;
      delay = 0.11*rank+0.127*(axis+2.5);
      side = -sign(axis)*(0.87+0.67*side);
    }
    dir = vec3f(side*breadth*min(1.,span/24.),liftY+0.83*(s.x-0.5),rank-2.5)/32.;
    var fuseK: f32 = fract(0.031*noiseKey+0.754878*branch);
    delay += 0.05*fuseK;
    speed = (30.6+2.8*fuseK)/radius;
    life *= 0.84+0.27*fuseK;
    gravity *= 1.21;
    paint = mix(primary,secondary,step(0.,side)); ash = mix(paint,copper,0.41);
    tip = 0.86; filament = 1.04; scatter = 0.62;
  `,
  motion: `
    var spin: f32 = sign(dir.x);
    // Ease into the curl without a lateral kick at ignition.
    var arc: f32 = (max(0.,q-0.32)+coast)*smoothstep(0.32,0.58,q);
    var turn: f32 = 1.-exp(-0.96*arc);
    var phi: f32 = turn*(9.2+dir.z*13.+0.47*(s.x-0.5));
    var curl: vec3f = vec3f(spin*sin(phi),1.-cos(phi),dir.z*7.*sin(phi));
    if (variant==1) { curl = vec3f(spin*cos(1.73*phi),0.,spin*sin(1.73*phi)); }
    if (variant==2) { curl = vec3f(-spin*sin(phi),cos(phi)-1.,spin*0.68*sin(phi)); }
    if (variant==3) { curl = vec3f(spin*(1.-cos(phi)),sin(phi),dir.z*8.*cos(phi)); }
    pos += curl*vec3f(min(1.,span/23.),1.,1.)*(5.1*turn);
  `,
  burn: `
    power *= 0.77*smoothstep(0.07,0.36,q);
  `,
};
