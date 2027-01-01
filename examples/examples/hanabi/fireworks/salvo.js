// Seconds, before the individual 0–57 ms fuse variation.
export const sweep = { step: 0.11, turn: 0.89, rank: 0.073 };

// Two four-shot salutes per station. A comet shares a course and a fuse
// with its grains, while the adjoining station answers on the offbeat.
export default {
  ground: true,
  stars: 96,
  drag: 0.86,
  gravity: 3.16,
  life: 2.03,
  trail: 1.58,
  variants: ["错扇追风", "双翼回扫", "合掌穿花", "阶梯流星"],
  shape: `
    var station: f32 = round(base.x/(span*0.978)+2.5);
    var axis: f32 = station-2.5;
    var wing: f32 = sign(axis);
    var odd: f32 = f32(u32(station)%2u);
    var jet: f32 = floor(star/12.);
    var volley: f32 = floor(jet*0.25);
    var rank: f32 = jet-4.*volley;
    var sweep: f32 = rank/3.;
    var flip: f32 = 1.-2.*volley;
    var fuse: f32 = fract(0.75488*jet+0.029*noiseKey);
    var run: f32 = (1.-2.*odd)*flip*(0.16+0.88*sweep);
    var rise: f32 = 52.-10.*sweep-4.*volley;
    delay = 0.15*rank+0.39*odd+volley*(0.96-0.38*odd);
    if (variant==1) {
      // The second pass retraces the first at a steeper angle.
      run = wing*flip*(1.74*sweep-0.87)*(1.-0.4*volley);
      rise = 43.+10.*volley-3.*abs(run);
      delay = 0.16*(abs(axis)-0.5)+0.72*volley+0.138*rank;
    } else if (variant==2) {
      run = -wing*flip*(1.32-0.24*rank);
      rise = 39.+4.1*rank;
      delay = 0.22*(2.5-abs(axis))+0.68*volley+0.13*rank;
    } else if (variant==3) {
      run = flip*(0.84-0.18*rank);
      rise = 38.+5.4*rank;
      // Let all four rightward comets clear station 5 before it replies.
      delay = ${sweep.step}*mix(station,5.-station,volley)+${sweep.turn}*volley+${sweep.rank}*rank;
    }
    // Keep the full reach on both passes of the step salute.
    if (variant!=3) { run *= 1.-0.55*step(2.,abs(axis))*step(0.,run*wing); }
    delay += 0.044*fuse+0.013*s.x;
    var reach: f32 = min(span,33.);
    dir = vec3f(run*reach,rise+2.2*(fuse-0.5),reach*(0.28*(fuse-0.5)+0.14*flip));
    dir = (dir+(s-0.5)*vec3f(0.32,0.88,0.38))/radius;
    speed = 0.963+0.076*fuse;
    gravity *= 1.32;
    life *= 0.86+0.24*fuse;
    paint = mix(primary,secondary,volley);
    ash = mix(copper,paint,0.51);
    tip = 0.95; filament = 1.14; scatter = 0.68; glitter = 1.37;
  `,
  burn: `
    power *= 0.89*smoothstep(0.045,0.22,q);
    if (lane>1.5) {
      power *= mix(1.,0.17+2.45*step(0.72,u.x),smoothstep(0.18,0.74,history));
    }
  `,
};
