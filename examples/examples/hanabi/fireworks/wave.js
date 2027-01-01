// A series of upright launches, with both height and ignition following the wave.
export default {
  ground: true,
  stars: 240,
  drag: 0.88,
  gravity: 2.34,
  life: 1.85,
  trail: 1.02,
  variants: ["长波接力", "双向潮汐", "鱼鳞叠浪", "错层涌泉"],
  shape: `
    var axis: f32 = round(base.x/(span*0.978)+2.5)-2.5;
    var slot: f32 = (floor(star/10.)+0.5)/24.;
    var along: f32 = axis+slot-0.5;
    var side: f32 = f32(u32(star/10.)%2u);
    var slope: f32 = 0.;
    var wave: f32 = sin(along*3.141593);
    delay = 0.305*(3.+along);
    if (variant==1) {
      wave = cos(abs(along)*5.235988);
      delay = 0.65*(3.-abs(along));
      slope = -along*0.053;
    } else if (variant==2) {
      wave = 1.-4.*abs(slot-0.5);
      slope = 0.63*(slot-0.5);
      delay = 0.81*slot+0.33*abs(axis);
    } else if (variant==3) {
      wave = cos(along*4.18879)*(2.*side-1.);
      slope = (side-0.5)*0.26;
      delay = 0.56+0.53*wave+side*0.73;
    }
    base.x = along*span;
    // Slightly different launch velocities break up the evenly lit crest.
    var fuseW: f32 = fract(0.057*noiseKey+0.754878*floor(star/10.));
    dir = vec3f(slope+0.042*(s.z-0.5),1.,0.128*(fuseW-0.5)+0.061*(s.x-0.5));
    speed = 1.29+wave*0.47+0.16*s.y+0.115*(fuseW-0.5);
    delay += 0.029*s.x+0.041*fuseW;
    gravity *= 1.29;
    life *= 0.83+0.26*fuseW;
    paint = mix(secondary,primary,smoothstep(-0.35,0.35,wave));
    ash = mix(copper,paint,0.48); tip = 0.8; filament = 0.64;
  `,
};
