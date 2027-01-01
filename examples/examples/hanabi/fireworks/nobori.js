// Yodogawa ascending effects. Only these four cues carry small side breaks.
// They borrow slots in the existing launch trail and fade before the main break.
export const risingEffects = `
    if (ornament>=0 && ornament<4 && liftIndex>=4. && liftIndex<244.) {
      var unitN: f32 = liftIndex-4.;
      var groupN: f32 = floor(unitN/80.);
      var grainN: f32 = unitN-80.*groupN;
      // Fuse marks are fixed in flight. Each little break follows the
      // carrier briefly, even though its fragments shed speed rapidly.
      var releaseN: f32 = 0.19+0.214*groupN+0.012*groupN*groupN;
      var tickN: f32 = max(0.,p-releaseN)*liftDuration;
      var coastN: f32 = 1.-exp(-gammaL*releaseN);
      var alongN: f32 = gainL*coastN/(gainL-1.);
      var heightN: f32 = (gainL*coastN-gammaL*releaseN)/normL;
      var acrossN: vec2f = mix(tubeL.xz,lift.xz,alongN)+windL*(releaseN-alongN);
      var originN: vec3f = vec3f(acrossN.x,mix(tubeL.y,lift.y,heightN),acrossN.y);
      var turnShellN: f32 = liftStyle.z+0.69*groupN*liftStyle.w;
      var azN: f32 = 2.399963*unitN+turnShellN;
      var deepN: f32 = (grainN+0.5)/40.-1.;
      var rayN: vec3f = vec3f(vec2f(cos(azN),sin(azN))*sqrt(max(0.,1.-deepN*deepN)),deepN);
      // Keep the small flowers round, with slight scatter, a short
      // ignition interval, and individual cooling at the rim.
      rayN=normalize(rayN+(u-0.5)*0.17);
      var ageN: f32 = max(0.,tickN-0.028*u.z);
      intensity=liftExposure;
      tint=mix(honey,vec3f(0.8,0.89,1.),0.47*groupN);
      size=0.074+0.031*u.x;
      power=(0.38+1.01*u.y)*(1.-smoothstep(0.15,0.34+0.16*u.x,ageN));
      pos=originN+rayN*(3.49+1.03*u.x)*(1.-exp(-6.9*ageN));
      if(ornament==1){
        var bankN: f32 = floor(grainN/10.);
        var turnN: f32 = bankN*2.39996+groupN+turnShellN;
        rayN=normalize(vec3f(cos(turnN),0.43*sin(turnN)+0.18,sin(1.37*turnN))+(u-0.5)*0.14);
        pos=originN+rayN*(4.+3.1*u.x)*(1.-exp(-5.1*ageN));
        tint=mix(copper,honey,1.-smoothstep(0.03,0.34,ageN));
      } else if (ornament==2){
        // Three small, localised white crackles. No full-frame flash.
        ageN=max(0.,tickN-0.05*u.y);
        pos=originN+rayN*2.47*(1.-exp(-12.*ageN));
        power=1.38*exp(-13.*ageN);
        tint=vec3f(0.87,0.94,1.);
      } else if (ornament==3){
        pos=originN+rayN*1.9*(1.-exp(-4.*ageN));
        pos.x+=0.52*ageN;
        power=0.93*(1.-smoothstep(0.38,0.81,ageN))*(1.-step(4.,grainN));
        tint=mix(vec3f(1.,0.041,0.009),honey,0.42*groupN);
        size=0.138;
      }
      var slipN: f32 = (1.-exp(-6.8*ageN))/6.8;
      var speedN: f32 = gammaL*(gainL*(1.-coastN)-1.)/(normL*liftDuration);
      pos.y += (lift.y-tubeL.y)*speedN*0.24*slipN-g*(ageN-slipN)/6.8;
      var sideN: f32 = gammaL*gainL*(1.-coastN)/(gainL-1.);
      var carryN: vec2f = ((lift.xz-tubeL.xz-windL)*sideN+windL)*(0.27*slipN/liftDuration);
      pos.x += carryN.x+(0.29+0.58*u.z)*ageN;
      pos.z += carryN.y;
      power*=smoothstep(0.,0.039,ageN)*(1.-smoothstep(0.87,0.997,p));
    }
`;

export default {
  variants: ["升小花锦菊", "升分花银雨", "升电光彩星", "升置光月"],
  stars: 834,
  drag: 1.48,
  gravity: 1.04,
  life: 2.75,
  trail: 1.12,
  shape: `
    var insideN: f32 = step(0.69,id);
    speed *= 0.99-0.46*insideN;
    paint=mix(primary,secondary,insideN); ash=mix(honey,paint,0.37);
    if(variant==1) {
      speed*=0.66+0.45*s.z;
      dir.y=0.12+0.82*dir.y;
      gravity*=2.12; strand*=1.53;
      ash=vec3f(0.78,0.83,1.);
    } else if(variant==2){
      speed=0.97+0.046*s.y;
      strand*=0.22; filament*=0.11;
      tip*=1.42;
      paint=mix(primary,secondary,step(0.51,s.x));
    } else if (variant==3) {
      if(id>0.97){
        speed*=0.54; gravity*=0.27;
        tip*=1.67; filament*=0.14;
        paint=heart; life*=1.24;
      } else {
        speed=0.92+0.14*s.x;
        life*=0.63;
        ash=mix(primary,copper,0.68);
      }
    }
  `,
  burn: `
    if(variant==0){tint=mix(tint,heart,smoothstep(0.43,0.62,phase)*step(0.72,speed));}
    if(variant==3 && id>0.97){power*=smoothstep(1.,1.47,q);}
  `,
};
