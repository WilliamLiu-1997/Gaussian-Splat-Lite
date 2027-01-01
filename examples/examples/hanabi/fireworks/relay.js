// Thirty-six pockets share a rolling cue. A single dim trace divides
// into two or more branches as the wave of ignition passes each station.
export default {
  ground: true,
  stars: 144,
  drag: 1.13,
  gravity: 3.55,
  life: 1.92,
  trail: 0.84,
  variants: ["燕翅接力", "追风蒲公英", "双向麦浪", "折线银冠"],
  shape: `
    var axis: f32 = round(base.x/(span*0.978)+2.5)-2.5;
    var pocket: f32 = floor(star/24.);
    var along: f32 = axis+(pocket-2.5)/6.;
    var odd: f32 = f32(u32(pocket)%2u);
    var rise: f32 = 34.-2.7*abs(along);
    var lean: f32 = 0.;
    delay = 0.49*(3.-abs(along));
    if (variant==1) {
      rise = 23.+10.*odd; lean = 4.4;
      delay = 0.26*(along+3.);
    } else if (variant==2) {
      lean = 6.*(1.-2.*odd); rise = 27.;
      delay = 0.255*(3.+along*sign(lean));
    } else if (variant==3) {
      rise = 23.+13.*abs(pocket-2.5)/2.5;
      delay = 0.42*abs(along)+0.083*abs(pocket-2.5);
    }
    base.x = along*span;
    var fuseR: f32 = fract(noiseKey*0.07+pocket*0.754878);
    delay += 0.061*fuseR;
    dir = vec3f(lean*min(1.,span/25.),rise+2.15*(fuseR-0.5),4.2*(fuseR-0.5))/30.;
    life *= 0.84+0.24*id;
    speed = 30./radius;
    tip = 0.84; filament = 0.82; scatter = 0.65;
    paint = mix(primary,secondary,odd); ash = mix(copper,paint,0.49);
  `,
  motion: `
    var ageB: f32 = max(0.,q-(0.63+0.029*dir.z*30.));
    var impulse: f32 = exp(-2.64*ageB);
    var az: f32 = star*2.39996;
    var spray: vec3f = vec3f(4.1*sign(s.x-0.5),3.3,1.3*cos(az));
    if (variant==1) { spray = vec3f(4.2*cos(az),4.2*sin(az),3.4*(id-0.5)); }
    if (variant==2) { spray = vec3f(6.8*sign(dir.x),7.*s.z-4.,2.1*sin(az)); }
    if (variant==3) { spray = vec3f(3.2*cos(az),-5.*s.y,3.1*sin(az)); }
    spray.x *= min(1.,span/26.);
    pos += spray*(1.-impulse+2.64*impulse*coast*smoothstep(0.,0.06,ageB))*(0.74+0.35*id);
  `,
  burn: `
    power *= smoothstep(0.04,0.29,q)*mix(0.088,0.79,smoothstep(0.61,0.75,q-0.87*dir.z));
  `,
};
