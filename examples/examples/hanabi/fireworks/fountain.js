// Arcing spray. Faster sparks leave a small bright crown above a wider shower.
export default {
  ground: true,
  stars: 970,
  drag: 1.25,
  gravity: 5.64,
  life: 1.71,
  trail: 1.02,
  variants: ["金砂喷泉", "鱼尾双喷", "层叠水冠", "交颈双泉"],
  shape: `
    var side: f32 = 2.*step(0.5,s.x)-1.;
    var arc: f32 = (s.x+s.y-1.)*0.65;
    delay = 2.06*spiral;
    speed = 0.54+1.01*s.z;
    if (variant==1) {
      arc = side*(0.38+0.26*s.y);
      speed *= 1.11;
    } else if (variant==2) {
      var tier: f32 = floor(3.*s.z);
      arc = (s.x-0.5)*(2.-tier*0.71);
      speed = 0.91+tier*0.405+0.087*s.y;
      delay = 1.45*spiral+0.27*tier;
    } else if (variant==3) {
      base.x += side*span*0.174;
      arc = -side*(0.235+0.25*s.y);
      delay = 1.72*spiral+0.32*step(0.,side);
    }
    // Changes in the jet affect a short cohort, then the fastest stars
    // clear the plume while cool particles brake near the mouth.
    var fluxF: f32 = 0.055*sin(14.7*delay+noiseKey)+0.029*sin(39.1*delay);
    speed *= 1.+fluxF;
    drag *= 0.84+0.37*id;
    gravity *= 1.15+0.22*s.y;
    life *= 0.66+0.52*s.z;
    dir = vec3f(sin(arc),cos(arc),0.48*(id-0.5)+0.16*(s.y-0.5));
    paint = mix(secondary,primary,step(0.33,s.z));
    ash = mix(copper,paint,0.32); glitter = 1.86;
    tip = 0.68; filament = 0.61; scatter = 1.18;
  `,
  burn: `
    var coolF: f32 = smoothstep(0.37,0.91,phase);
    power *= 0.83-0.27*coolF;
    tint = mix(tint,copper,0.69*coolF);
  `,
};
