// Each small cluster is a single comet. The ignition front races along the bank.
export default {
  ground: true,
  stars: 192,
  drag: 0.66,
  gravity: 1.55,
  life: 1.97,
  trail: 1.45,
  variants: ["单向追光", "两翼合拢", "中开剪刀", "双梭交错"],
  shape: `
    var slot: f32 = (floor(star/8.)+0.5)/24.;
    var axis: f32 = round(base.x/(span*0.978)+2.5)-2.5;
    var travel: f32 = (axis+slot+2.5)/6.;
    var inward: f32 = 1.-2.*step(0.5,travel);
    var rake: f32 = 0.46;
    delay = travel*1.95;
    if (variant==1) {
      rake = inward*0.53;
      delay = 3.48*min(travel,1.-travel);
    } else if (variant==2) {
      rake = -inward*(0.21+0.53*abs(travel-0.5));
      delay = 3.56*abs(travel-0.5);
    } else if (variant==3) {
      var passId: f32 = f32(u32(star/8.)%2u);
      rake = mix(0.72,-0.72,passId);
      delay = 1.87*mix(travel,1.-travel,passId);
    }
    base.x = span*(axis+slot-0.5);
    var fuseZ: f32 = fract(0.119*noiseKey+0.754878*floor(star/8.));
    rake += 0.028*(s.x-0.5)+0.041*(fuseZ-0.5);
    dir = vec3f(sin(rake),cos(rake),0.16*(fuseZ-0.5)+0.041*(s.x-0.5));
    speed = 1.74+0.093*s.z+0.15*sin(37.7*travel)+0.096*fuseZ;
    delay += 0.023*s.y+0.025*fuseZ;
    gravity *= 1.53;
    life *= 0.81+0.32*fuseZ;
    paint = mix(primary,secondary,step(0.,sin(75.4*travel)));
    ash = mix(copper,paint,0.53);
    scatter = 0.76; filament = 0.8; tip = 1.08;
  `,
};
