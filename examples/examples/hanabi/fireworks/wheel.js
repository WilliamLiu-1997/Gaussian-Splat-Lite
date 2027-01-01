// Successive sparks are emitted tangentially. Already released grains drift freely.
export default {
  ground: true,
  stars: 624,
  drag: 1.47,
  gravity: 1.24,
  life: 1.18,
  trail: 0.68,
  variants: ["双臂旋花", "六瓣风车", "同心逆转", "双色旋泉"],
  shape: `
    var arm: f32 = f32(u32(star)%6u);
    var spin: f32 = 1.-2.*step(0.,base.x);
    var disk: f32 = min(span*0.49,radius*0.62);
    var phase0: f32 = arm*3.141593;
    var turnRate: f32 = 4.7;
    var second: f32 = step(3.,arm);
    // Each spinning arm is fed by a comet from the same point below the hub.
    handoff.y = 4.2+disk;
    flight = 0.38+0.014*disk;
    if (variant==1) {
      phase0 = arm*1.047198;
      turnRate = 2.96;
    } else if (variant==2) {
      spin *= 1.-2.*second;
      phase0 = arm*2.094395;
      disk *= 1.-0.46*second;
    } else if (variant==3) {
      spin *= 1.-2.*second;
      phase0 = arm*2.094395;
      base.x += (second-0.5)*disk;
      disk *= 0.54;
    }
    delay = 2.16*spiral;
    // The rotor spins up smoothly, then slows as the thrust tails off.
    var rampW: f32 = delay-0.18*(1.-exp(-5.55*delay));
    var theta: f32 = phase0 + spin*turnRate*rampW*(1.17-0.062*delay) + 0.087*(s.x-0.5);
    var tiltW: f32 = 0.22*sin(noiseKey);
    dir = vec3f(cos(theta),sin(theta),tiltW*cos(theta)+0.14*(s.z-0.5));
    life *= 0.79+0.31*s.y;
    handoff += vec3f(dir.y,-dir.x,0.)*spin*disk*0.17;
    speed = (1.04+0.15*s.y)*disk/radius;
    if (variant==3) {
      // Twin angled jets revolve about vertical axes, each with a
      // slightly different cone angle and a rising core of bright spray.
      var flareW: f32 = 0.21+0.69*s.y;
      dir = vec3f(flareW*cos(theta),1.83-0.82*flareW,flareW*sin(theta));
      dir.x += (second-0.5)*0.52;
      handoff = vec3f(0.,0.,0.);
      flight = 0.;
      delay += 0.12*second;
      speed = (1.65+0.43*s.z)*disk/radius;
      strand *= 1.23;
    }
    paint = mix(primary,secondary,second); ash = mix(paint,copper,0.44);
    tip = 0.72; glitter = 1.36; filament = 0.52; scatter = 0.57;
  `,
};
