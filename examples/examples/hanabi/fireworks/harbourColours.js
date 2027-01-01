import { drop } from "../engine/shaders/drop.js";
import { sparkle } from "../engine/shaders/sparkle.js";

// Sydney 2019 colour fields and 2016 candy-coloured crackers / violet drops.
// The first break scatters light through irregular sectors on a sphere. The
// other two use 96 moving masses, each with a separate time of disintegration.
const fracture = "q-(0.58+0.53*s.x+0.14*dir.y)";
export default {
  variants: ["流彩琉璃", "糖彩爆星", "紫晶闪滴"],
  stars: 1344,
  drag: 1.38,
  gravity: 1.22,
  life: 2.97,
  trail: 0.68,
  shape: `
    if(variant==0) {
      var azC: f32 = 2.56*dir.x-1.71*dir.z+0.017*noiseKey;
      var colourC: f32 = sin(azC+2.76*dir.y)+0.75*cos(4.87*dir.y+dir.z)+0.68*sin(4.*dir.z-3.*dir.x);
      paint = mix(mix(primary,secondary,step(-0.38,colourC)),heart,step(0.56,colourC));
      if(colourC>1.37){paint = vec3f(0.97,0.18,0.037);}
      paint = mix(paint,vec3f(1.,0.85,0.72),0.095*s.z);
      var emberC: f32 = step(0.83,id);
      speed = (0.978+0.04*s.x)*(1.-0.42*emberC);
      delay += 0.18*emberC;
      ash = 0.63*paint;
      filament *= 0.32;
      tip *= 1.22;
    } else {
      var packC: f32 = floor(star/14.);
      var axisC: f32 = (packC+0.5)/48.-1.;
      var azP: f32 = 2.39996*packC+noiseKey;
      var widthP: f32 = sqrt(1.-axisC*axisC);
      dir = vec3f(widthP*cos(azP),axisC,widthP*sin(azP));
      s.x=fract(packC*0.754877+0.036*noiseKey);
      s.z=fract(packC*0.569844+0.061*noiseKey);
      speed=0.69+0.28*s.z;
      delay=0.051*s.z;
      paint=mix(mix(primary,secondary,step(0.31,s.z)),heart,step(0.69,s.z));
      ash = mix(honey,paint,0.37);
      if(variant==2) {
        dir.y = dir.y*0.69+0.33;
        gravity *= 2.41;
        speed *= 1.06;
        life = 2.87+0.43*s.y;
        paint = mix(primary,secondary,0.65*s.z);
        ash = mix(primary,vec3f(0.24,0.05,0.65),0.51);
        strand *= 1.44;
        filament *= 0.58;
        scatter *= 0.63;
      }
    }
  `,
  motion: `
    if(variant>0){
      var tC: f32 = max(0.,${fracture});
      var zC: f32 = (f32(u32(star)%14u)+0.5)/7.-1.;
      var jetsC: vec3f = vec3f(vec2f(cos(angle),sin(angle))*sqrt(1.-zC*zC),zC);
      var brakeC: f32 = exp(-3.33*tC);
      var pathC: f32 = 1.-brakeC+3.33*brakeC*coast*smoothstep(0.,0.052,tC);
      if(variant==1){
        pos += jetsC*radius*(0.083+0.073*s.y)*pathC;
        paint = mix(paint,vec3f(1.,0.85,0.64),smoothstep(0.43,1.17,tC)*s.y);
      } else {
        pos += jetsC*radius*(0.03+0.043*s.y)*pathC;
        ${drop("tC", 1.56, "1.28+2.4*id", "dustTime")}
        tip *= 1.18+0.23*s.y;
      }
    }
  `,
  burn: `
    if(variant==0){
      var crossC: f32 = 0.91+0.37*dir.y+0.26*dir.z+0.16*(id-0.5);
      tint = mix(tint,tint.yzx,smoothstep(crossC-0.08,crossC+0.43,q));
      power *= 0.29+0.68*smoothstep(0.07,0.64,q);
    } else {
      var hitC: f32 = ${fracture};
      var headC: f32 = 1.-step(0.5,f32(u32(star)%14u));
      ${sparkle("q*(1.83+1.06*s.y)+id", 0.48)}
      var scatterC: f32 = 0.13+1.97*glow;
      if(variant==1) {scatterC += 1.4*exp(-7.*abs(hitC-0.2*s.y));}
      else { tint = mix(tint,heart,0.27*glow*hot); }
      power *= mix(headC*1.57,scatterC,smoothstep(0.,0.14,hitC-0.068*s.y));
    }
  `,
};
