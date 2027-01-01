// A rising lance sheds short horizontal whorls along its stem. Stacked
// breaks open at different heights, leaving spaces between the tiers.
export default {
  ground: true,
  stars: 432,
  drag: 1.79,
  gravity: 3.48,
  life: 1.32,
  trail: 0.65,
  variants: ["步步生花", "层楼金盏", "双生花柱", "棕榈灯台"],
  shape: `
    var axis: f32 = round(base.x/(span*0.978)+2.5)-2.5;
    var tier: f32 = floor(star/36.);
    var level: f32 = tier/11.;
    var bearing: f32 = 2.39996*star+noiseKey;
    var top: f32 = 5.+22.*level;
    var lean: f32 = 0.;
    var reach: f32 = 2.7+1.46*sin(12.6*level);
    var rise: f32 = 3.6+1.45*s.y;
    delay = 0.65*level+0.074*(axis+2.5);
    if (variant==1) {
      var stepY: f32 = floor(tier/3.);
      top = 7.+6.4*stepY; reach = 9.3-1.69*stepY;
      rise = 2.8+3.8*s.z;
      delay = 0.24*(3.-stepY)+0.05*tier;
    } else if (variant==2) {
      lean = (1.-2.*f32(u32(tier)%2u))*(1.8+4.4*level);
      reach = 4.6-2.1*level;
      delay = 0.18*abs(axis)+0.41*level;
    } else if (variant==3) {
      var cap: f32 = step(4.,tier);
      top = mix(5.+tier*4.2,22.+2.7*level,cap);
      reach = mix(1.9,5.6+5.4*s.y,cap);
      rise = mix(5.9,1.7+5.3*s.x,cap);
      delay = 0.18*(2.5-abs(axis))+0.059*tier;
    }
    var fuseP: f32 = fract(0.071*noiseKey+0.56984*tier);
    top += 1.9*(fuseP-0.5);
    delay += 0.053*fuseP;
    flight = 0.32+0.022*top;
    life *= 0.76+0.32*s.y;
    handoff = vec3f(lean*min(1.,span/25.),top,1.4*sin(tier));
    arrival = vec3f(handoff.x*0.83,5.,handoff.z*0.83);
    liftGain = 0.062;
    reach *= (0.68+0.38*id)*min(1.,span/24.);
    dir = vec3f(reach*cos(bearing),rise+1.7*(s.z-0.5),reach*sin(bearing))/9.+arrival/(9.*drag);
    speed = 9./radius;
    paint = mix(primary,secondary,step(0.56,level)); ash = mix(copper,paint,0.49);
    tip = 0.74; filament = 0.53; scatter = 0.72;
  `,
  burn: `
    power *= 0.68*smoothstep(0.,0.13,q);
  `,
};
