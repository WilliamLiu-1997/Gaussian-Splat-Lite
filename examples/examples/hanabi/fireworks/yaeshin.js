import {
  colourChange,
  ringFinish,
  scintillate,
  sparkle,
} from "../engine/shaders/sparkle.js";

const greenTip = colourChange(0.69, 1.15, 0.16);
const silverTip = colourChange(1.4, 1.9, 0.19);

// Three through six shells. Give the outer bands proportionally more stars.
export default {
  variants: ["八重芯珠菊", "三重芯交替闪", "四重芯追光", "五重芯绿梢银点灭"],
  stars: 1016,
  drag: 1.43,
  gravity: 0.81,
  life: 2.96,
  trail: 0.53,
  firelight({ variant }, t) {
    if (variant !== 3) return;
    const green = [0.028, 1, 0.22];
    return t < 1.3
      ? greenTip.light([1, 0.62, 0.18], green, t)
      : silverTip.light(green, [0.84, 0.92, 1], t);
  },
  shape: `
    var countR: f32 = 3.+f32(variant);
    var band: f32 = floor(sqrt(0.25+spiral*countR*(countR+1.))-0.5);
    var zR: f32 = (spiral*countR*(countR+1.)-band*(band+1.))/(band+1.)-1.;
    dir = normalize(vec3f(sqrt(max(0.,1.-zR*zR))*vec2f(cos(angle),sin(angle)),zR)+(s-0.5)*0.036);
    var level: f32 = (1.+band)/countR;
    var ink: f32 = f32(u32(band)%3u);
    paint = mix(mix(primary,secondary,step(0.5,ink)),heart,step(1.5,ink));
    speed = level*(0.992+0.016*s.x);
    ash = paint*0.65;
    scatter *= 0.55;
    filament *= 0.4;
    tip *= 1.09;
    if (variant==0) { strand *= 2.13*level; filament*=0.42+1.78*level; }
    if (variant==1) { delay += f32(u32(band)%2u)*0.17; }
    if (variant==2) { delay += (1.-level)*0.75; }
    var finishR: f32 = model.w;
    if (variant==2) { finishR -= 0.29*level; }
    if (variant!=3) { ${ringFinish("finishR", 0.59)} }
    if (variant==3) {
      // Five pistils and a common envelope. Let the outer stars clear
      // the centre before the innermost ones catch, keeping the ratios
      // of the expanding shells stable even in the first half second.
      delay = 0.015*s.z+0.052*(1.-level);
      speed = level*(0.997+0.006*s.x);
      paint = vec3f(1.,0.7,0.16);
      if (band==1.) { paint = vec3f(0.022,0.22,1.); }
      if (band==2.) { paint = vec3f(1.,0.034,0.085); }
      if (band==3.) { paint = vec3f(0.06,0.97,0.58); }
      if (band==4.) { paint = vec3f(0.24,0.095,1.); }
      if (band==5.) { paint = vec3f(1.,0.62,0.18); }
      ash = paint*0.71;
      strand *= 0.44;
      filament *= 0.31;
      tip *= 0.96;
      // Let the inner layers dim in sequence. The final layer burns longer.
      if (band<5.) { ${ringFinish("1.60+0.118*band", 0.46)} }
      if (band==5.) {
        life = model.w-0.07+0.092*s.z;
        strand = 0.49;
        filament = 0.74;
        ash = copper;
        fadeStart = 0.87;
      }
    }
  `,
  burn: `
    if (variant==1) {
      ${sparkle("q*(1.53+0.16*s.x)+0.5*floor(speed*4.+0.5)+0.11*s.z", 0.69)}
      power *= 0.17+1.06*glow;
    }
    if (variant==3 && speed>0.91) {
      // The colour belongs to the star at the time of emission. A green
      // tip can still have warm sparks behind it. Only the rim strobes.
      var localR: f32 = q+delay+0.024*(s.y-0.5);
      var greenR: f32 = smoothstep(0.86,0.975,localR);
      var silverR: f32 = smoothstep(1.55,1.75,localR);
      tint = mix(tint,vec3f(0.028,1.,0.22),${greenTip.shader("localR")});
      tint = mix(tint,vec3f(0.84,0.92,1.),${silverTip.shader("localR")});
      ${scintillate("(q-1.64)*(2.02+1.38*s.y)+0.58*id+0.14*s.z", 0.46)}
      power *= mix(1.,0.046+2.04*glow,silverR);
      if (lane>1.5) { power *= 1.-0.91*greenR; }
      else { size *= 1.+0.19*silverR*glow; }
    }
  `,
};
