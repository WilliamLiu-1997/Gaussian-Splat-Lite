// Twelve short pulses from the existing ports. Each pulse carries a hot
// core above a wider skirt of slower, short-lived charcoal grains.
export default {
  ground: true,
  stars: 384,
  drag: 1.46,
  gravity: 3.4,
  life: 2.45,
  trail: 0.94,
  variants: ["月白流苏", "双簇金穗", "彩芯金雨", "碎金芦花"],
  shape: `
    var station: f32 = round(base.x/(span*0.978)+2.5);
    var axis: f32 = station-2.5;
    var pulse: f32 = floor(star/32.);
    var layer: f32 = f32(u32(pulse)%2u);
    var side: f32 = 1.-2.*f32(u32(station)%2u);
    var height: f32 = 31.;
    var width: f32 = 11.;
    var lean: f32 = 0.;
    paint = mix(honey,heart,0.61);
    delay = 0.096*station+0.049*pulse;
    if (variant==1) {
      side = 1.-2.*layer;
      height = 23.+15.*layer;
      width = 8.+4.*(1.-layer);
      delay = 0.28*layer+0.036*pulse+0.13*abs(axis);
      paint = mix(honey,primary,layer);
    } else if (variant==2) {
      side = 1.-2.*layer;
      height = 37.-1.3*pulse;
      delay = 0.078*pulse;
      paint = mix(honey,mix(primary,secondary,layer),step(0.76,s.z));
    } else if (variant==3) {
      side = -sign(axis);
      height = 40.-3.5*abs(axis);
      width = 15.;
      lean = side*3.;
      delay = 0.26*(2.5-abs(axis))+0.043*pulse;
      paint = mix(honey,vec3f(1.,0.88,0.62),s.z*s.z);
    }
    base.x -= side*span*mix(0.49,0.28,step(2.5,f32(variant)));
    var fuseP: f32 = fract(0.113*noiseKey+0.56984*pulse);
    delay += 0.041*fuseP+0.035*s.y;
    var rim: f32 = sqrt(s.x);
    var liftP: f32 = height*(0.75+0.32*s.z-0.38*s.x+0.12*fuseP);
    var driftP: f32 = width*rim*(0.61+0.45*s.y);
    dir = vec3f(lean+driftP*cos(angle),liftP,driftP*sin(angle))/32.;
    speed = 32./radius;
    drag *= 0.87+0.36*s.y;
    life *= 0.64+0.45*s.z;
    strand *= 0.55+0.72*s.y;
    ash = mix(copper,honey,0.26);
    tip = 0.65+0.38*s.z; filament = 0.53+0.22*s.z;
    glitter = 1.88; scatter = 1.36;
  `,
  burn: `
    tint = mix(tint,copper,0.59*smoothstep(0.26,0.91,phase));
    power *= (0.46+0.46*s.z)*smoothstep(0.,0.09,q);
  `,
};
