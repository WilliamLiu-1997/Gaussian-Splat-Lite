// A low carrier throws a shallow stream across its neighbour. Individual
// grains separate in depth, skim through the apex and fall under gravity.
export default {
  ground: true,
  stars: 360,
  drag: 0.68,
  gravity: 5.96,
  life: 2.06,
  trail: 0.84,
  variants: ["掠水金梭", "回头浪", "双层侧抛", "雁行越岸"],
  shape: `
    var axis: f32 = round(base.x/(span*0.978)+2.5)-2.5;
    var pod: f32 = floor(star/90.);
    var odd: f32 = f32(u32(pod)%2u);
    var side: f32 = -sign(axis);
    var liftY: f32 = 8.+1.4*pod;
    var run: f32 = 1.36;
    var climb: f32 = 17.+5.3*s.x;
    delay = 0.164*pod+0.19*(2.5-abs(axis));
    if (variant==1) {
      side *= 1.-2.*odd;
      run = 0.98+0.38*odd; liftY = 13.-6.*odd;
      // Short outward replies belong only to the paired return wave.
      if (abs(axis)>2. && axis*side>0.) { run *= 0.34; }
      climb = 8.+15.*odd+5.*s.y;
      delay = 0.22*pod+0.047*(axis+2.5);
    } else if (variant==2) {
      liftY = 6.+10.6*odd;
      run = 1.55-0.7*odd; climb = 17.+6.*s.x-7.*odd;
      delay = 0.34*floor(pod*0.5)+0.2*(abs(axis)-0.5);
    } else if (variant==3) {
      // One continuous rightward chase, including the last station.
      side = 1.;
      run = 1.73-0.31*pod; liftY = 14.-2.7*pod;
      climb = 14.+5.7*s.x; delay = 0.08*pod;
    }
    var width: f32 = min(29.,span);
    flight = 0.31+0.013*liftY;
    handoff = vec3f(side*width*0.078,liftY,1.4*pod-2.);
    arrival = vec3f(handoff.x/flight,6.,handoff.z/flight);
    liftGain = 0.048;
    dir = vec3f(side*width*run*(0.78+0.41*s.z),climb,7.9*(id-0.5))/24.;
    var fuseS: f32 = fract(0.053*noiseKey+0.754878*pod);
    delay += 0.049*fuseS;
    speed = (22.7+2.52*fuseS)/radius;
    dir += arrival/(24.*drag);
    life *= 0.84+0.22*s.z;
    paint = mix(primary,secondary,odd); ash = mix(honey,paint,0.52);
    tip = 0.76; glitter = 1.55; filament = 0.57;
  `,
  burn: `
    power *= 0.67*smoothstep(0.,0.13,q)*smoothstep(0.,2.1,pos.y);
  `,
};
