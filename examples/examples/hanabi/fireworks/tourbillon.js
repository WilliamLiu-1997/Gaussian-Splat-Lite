// Three-dimensional showers of turning stars. Each little bundle opens
// along its own axis. Only the horizontal cloud has a common roll.
export default {
  variants: ["金穗散蕊", "蓝焰银砂", "横卷星云", "绯霞碎锦"],
  stars: 294,
  drag: 1.22,
  gravity: 1.17,
  life: 2.77,
  trail: 1.28,
  shape: `
    if (variant==2) {
      var bladeT: f32 = floor(6.*spiral);
      var biasT: f32 = fract(bladeT*0.618+0.031*noiseKey)-0.5;
      var az: f32 = 6.283185*bladeT/6.+0.19*(s.y-0.5)+noiseKey+0.33*biasT;
      dir = vec3f(cos(az),sin(az),0.56*(s.x-0.5)+0.31*biasT);
      speed = 0.34+0.63*s.z+0.13*biasT;
      paint = mix(primary,secondary,smoothstep(0.52,0.86,s.z));
      ash = mix(paint,honey,0.23);
      filament = 0.83; scatter = 0.76;
    } else {
      // 21 small sheaves of 14 grains, 42 of 7, or 14 of 21.
      var countT: f32 = 21.;
      if (variant==1) { countT = 42.; }
      if (variant==3) { countT = 14.; }
      var podT: f32 = floor(countT*spiral);
      var seedT: f32 = fract(podT*0.754878+noiseKey*0.063);
      var yawT: f32 = 2.399963*podT+noiseKey+0.21*(seedT-0.5);
      var zT: f32 = 1.-2.*(podT+0.5)/countT;
      dir = vec3f(sqrt(1.-zT*zT)*vec2f(cos(yawT),sin(yawT)),zT);
      dir = normalize(dir+0.041*(s-0.5));
      delay = 0.078*seedT;
      speed = 0.76+0.15*seedT;
      life = model.w*(0.89+0.17*s.z);
      paint = mix(honey,primary,0.41);
      ash = mix(copper,honey,0.29);
      if (variant==1) {
        speed = 0.68+0.29*seedT;
        paint = mix(vec3f(0.14,0.42,1.),primary,0.34);
        ash = paint*0.68;
        strand *= 0.42; filament *= 0.48;
      }
      if (variant==3) {
        speed = 0.61+0.21*seedT;
        paint = mix(vec3f(1.,0.048,0.053),primary,0.16);
        ash = mix(paint,copper,0.48);
        strand *= 0.69;
      }
      scatter *= 0.78;
    }
  `,
  motion: `
    if (variant==2) {
      var bend: f32 = (3.18-2.12*s.z+0.39*(s.x-0.5))*0.69;
      var spin: f32 = bend*(1.-radial);
      var c: f32 = cos(spin);
      var d: f32 = sin(spin);
      var rise: vec3f = vec3f(0.,cos(1.09),sin(1.09));
      var x: f32 = dir.x*c-dir.y*d;
      var y: f32 = dir.y*c+dir.x*d;
      var outward: vec3f = vec3f(x,0.,0.)+y*rise+dir.z*vec3f(0.,-rise.z,rise.y);
      var tangent: vec3f = (x*rise-vec3f(y,0.,0.))*(distanceOut*bend*drag*radial);
      pos += (outward-dir)*(distanceOut+radialSpeed*coast)+tangent*coast;
      dir = outward*radialSpeed+tangent;
      radialSpeed = 1.;
    } else {
      // The secondary impulse is local to the moving carrier. Its hot
      // grains keep the ejection velocity, then cool under ordinary drag.
      var flareT: f32 = 0.47+0.23*s.x;
      var extentT: f32 = 0.19;
      if (variant==1) { flareT = 0.31+0.42*s.x; extentT = 0.125; }
      if (variant==3) { flareT = 0.84+0.25*s.x; extentT = 0.265; }
      var localT: f32 = max(0.,q-flareT);
      var turnT: f32 = exp(-2.31*localT);
      var axisT: vec3f = normalize(vec3f(-dir.y,dir.x,0.));
      var rollT: f32 = 6.283185*id;
      var sprayT: vec3f = cos(rollT)*axisT+sin(rollT)*cross(dir,axisT);
      sprayT = sprayT*(0.38+0.66*s.y)+dir*(s.z-0.31);
      if (variant==0) { sprayT.y -= 0.52*s.y; }
      var kickT: vec3f = radius*extentT*sprayT;
      var jetT: f32 = 2.31*turnT*smoothstep(0.,0.057,localT);
      pos += kickT*(1.-turnT+jetT*coast);
      extraVelocity += kickT*jetT;
      var litT: f32 = smoothstep(0.,0.48,localT);
      if (variant==0) {
        paint = mix(paint,vec3f(1.,0.93,0.72),litT*step(0.43,s.x));
      } else if (variant==1) {
        paint = mix(paint,vec3f(0.89,0.97,1.),litT*step(0.47,s.z));
      } else {
        paint = mix(paint,mix(honey,vec3f(1.,0.93,0.77),s.y),litT);
        ash = mix(ash,copper,litT);
      }
      tip *= 0.84+0.36*smoothstep(0.,0.17,localT);
    }
  `,
  burn: `
    power *= 0.22+0.71*smoothstep(0.04,0.35,q-0.13*s.x);
    if (variant==1 && s.z>=0.47) {
      power *= 1.+1.26*pow(max(0.,sin(18.7*q+6.283185*s.y)),5.);
    }
    if (variant==3) {
      power *= 0.8+0.92*exp(-6.*abs(q-0.96-0.25*s.x));
    }
  `,
};
