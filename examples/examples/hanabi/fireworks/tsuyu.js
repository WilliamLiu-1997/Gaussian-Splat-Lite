// Hiroshima and Yodogawa: a final bead before extinction, a two-stage
// colour change, a coordinated core change and a shell shedding fine motes.
import { sparkle } from "../engine/shaders/sparkle.js";
export default {
  variants: ["双芯锦先红光露", "锦牡丹先二化", "变芯同刻换彩", "细波崩银"],
  stars: 1064,
  drag: 1.39,
  gravity: 1.28,
  life: 2.86,
  trail: 1.07,
  shape: `
    var radiusT: f32 = 0.986+0.028*s.y;
    paint = honey; ash = copper;
    speed = radiusT;
    if(variant==0){
      speed*=0.29+0.32*step(0.101,id)+0.39*step(0.343,id);
      if(id<0.343) {
        paint=mix(secondary,heart,step(0.101,id)); ash=paint;
        strand*=0.36; filament*=0.41;
      }
      life=2.66+0.08*s.x;
      fadeStart=0.875; coolingTail=0.14+0.14*s.z;
    } else if(variant==1){
      strand*=0.17; filament*=0.065; tip*=1.38; fadeStart=0.86;
      life = 2.74+0.092*s.z;
    } else if(variant==2){
      if(id<0.31){speed*=0.46; strand*=0.7;}
      paint=mix(primary,secondary,step(0.31,id));
      ash=mix(copper,paint,0.54);
      life=2.45+0.048*s.z; fadeStart=0.86;
    } else {
      speed*=0.51+0.59*sqrt(s.x);
      strand*=1.91;gravity*=1.83;
      ash=vec3f(0.72,0.82,1.);paint=primary;
      glitter*=2.33;scatter*=1.26;
      life*=1.15;
    }
  `,
  motion: `
    if(variant==3) {
      var dustT: f32 = smoothstep(0.51,1.05,q)*dt;
      pos+=(u-0.5)*dustT*1.95;
      pos.y -= 0.53*dustT;
    }
  `,
  burn: `
    if(variant==0 && id>=0.343) {
      tint=mix(tint,vec3f(1.,0.016,0.038),smoothstep(0.29,0.5,phase));
      var beadAge: f32 = phase+0.047*(s.y-0.5);
      var pearlT: f32 = smoothstep(0.804,0.847,beadAge)*(1.-smoothstep(0.855,1.052,beadAge));
      tint=mix(tint,vec3f(1.,0.71,0.51),pearlT*hot);
      power*=0.71+2.14*pearlT;
      size*=1.+0.41*pearlT*hot;
    }
    if(variant==1){
      var turnT: f32 = q-0.18*(s.z-0.5);
      tint=mix(mix(tint,secondary,smoothstep(0.35,0.85,turnT)),heart,smoothstep(1.16,1.69,turnT));
      power*=0.84+0.48*smoothstep(1.27,1.61,q);
    }
    if(variant==2) {
      var normalT: f32 = smoothstep(0.89,1.36,q+delay-0.08*(s.z-0.5));
      tint=mix(tint,mix(heart,primary,step(0.31,id)),normalT);
    }
    if(variant==3) {
      ${sparkle("q*(1.82+1.05*s.z)+id", 0.41)}
      var fallingT: f32 = smoothstep(0.54,1.36,q);
      tint=mix(tint,vec3f(0.83,0.92,1.),fallingT);
      power*=mix(0.66,0.061+1.76*glow+0.42*pow(u.x,5.),fallingT);
    }
  `,
};
