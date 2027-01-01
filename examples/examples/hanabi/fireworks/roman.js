// Successive beads from three Roman candles. Each compact head has only
// a short fringe of hot metal, leaving dark gaps between shots.
export default {
  ground: true,
  stars: 144,
  drag: 0.98,
  gravity: 3.25,
  life: 1.54,
  trail: 0.36,
  variants: ["连珠三叠", "交错珠链", "孔雀点翠", "回旋彩珠"],
  shape: `
    var station: f32 = round(base.x/(span*0.978)+2.5);
    var shot: f32 = floor(star/8.);
    var beat: f32 = floor(shot/3.);
    var tube: f32 = shot-3.*beat-1.;
    var odd: f32 = f32(u32(beat)%2u);
    var bank: f32 = sign(station-2.5);
    var width: f32 = min(28.,span);
    var rake: f32 = 0.04*tube;
    var reach: f32 = 46.-3.1*beat;
    var depth: f32 = tube*1.6;
    delay = 0.32*beat+0.084*(tube+1.)+0.061*station;
    if (variant==1) {
      rake = -0.42*tube+0.15*(odd-0.5);
      reach = 37.+8.*odd;
      delay = 0.29*beat+0.135*abs(station-2.5);
    } else if (variant==2) {
      rake = tube*(0.16+0.051*beat);
      reach = 28.+3.9*beat-4.*abs(tube);
      delay = 0.31*beat+0.19*abs(tube)+0.11*(2.5-abs(station-2.5));
    } else if (variant==3) {
      var yaw: f32 = bank*(beat*0.86+tube*2.0944);
      rake = 0.28*cos(yaw); depth = 7.*sin(yaw);
      delay = 0.30*beat+0.08*(tube+1.)+0.16*(bank+1.);
    }
    base.x += width*tube*0.145;
    dir = vec3f(rake*width+0.29*(s.x-0.5),reach+0.41*(s.y-0.5),depth)/30.;
    var fuseR: f32 = fract(0.067*noiseKey+0.754878*shot);
    speed = (28.8+2.38*fuseR)/radius;
    delay += 0.043*fuseR;
    life *= 0.82+0.27*fuseR;
    gravity *= 1.27;
    paint = mix(primary,secondary,odd);
    if (tube==0.) { paint = heart; }
    ash = mix(honey,paint,0.67);
    tip = 1.72; filament = 0.27; scatter = 0.62;
  `,
  burn: `
    power *= 0.75*smoothstep(0.06,0.24,q);
    tint = mix(tint,honey,0.46*smoothstep(0.57,0.93,phase));
  `,
};
