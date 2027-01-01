// Zanko. Once the outer fire recedes, a few sheltered lights hang in the wind.
export default {
  variants: ["孤灯残光", "三星伴月", "浮灯花环", "两岸渔灯"],
  stars: 544,
  drag: 1.38,
  gravity: 1.08,
  life: 4.74,
  trail: 0.85,
  shape: `
    if (star<528.) {
      var z: f32 = (star+0.5)/264.-1.;
      dir = vec3f(sqrt(1.-z*z)*vec2f(cos(angle),sin(angle)),z);
      life = 1.89+0.27*s.z;
      ash = mix(honey,primary,0.68);
      if (variant==1) { speed *= 0.68+0.29*step(0.32,id); dir.y += 0.18; }
      if (variant==2) { dir.y *= 0.78; speed *= 0.91+0.06*s.x; }
      if (variant==3) { dir = dir*0.74+vec3f(0.26,0.18,0.15)*sign(dir.x); }
    } else {
      var lamp: f32 = star-528.;
      var az: f32 = lamp*2.399963+noiseKey;
      dir = vec3f(0.,0.09,0.);
      if (variant==1) {
        az = lamp*2.094395+1.53;
        dir = vec3f(0.29*cos(az),0.27*sin(az)+0.08,0.16*cos(az));
      }
      if (variant==2) { dir = vec3f(0.61*cos(az),0.26*sin(az)+0.13,0.49*sin(az)+0.26*cos(az)); }
      if (variant==3) { dir = vec3f(0.32*sign(lamp-7.5),0.46*s.z,0.28*sin(az)); }
      dir += (s-0.5)*0.106;
      speed = 0.85+0.21*s.x;
      gravity = 0.36;
      life = model.w*(0.87+0.16*s.z);
      strand = 0.37;
      paint = mix(secondary,heart,step(0.49,s.x));
      ash = mix(paint,copper,0.46);
      tip = mix(3.4,2.31,step(1.5,f32(variant)));
      filament = 0.;
    }
  `,
  motion: `
    if (star>=528.) {
      // Once the parachute opens, crosswind gradually takes over.
      var driftZ: f32 = max(0.,q-1.17);
      var sway: f32 = 1.-exp(-1.06*driftZ);
      pos.x += (driftZ-sway/1.06)*(0.1+0.08*s.x);
      pos.z += sin(1.67*driftZ+star)*0.37*sway;
    }
  `,
  burn: `
    if (star>=528.) {
      var count: f32 = 1.+2.*step(0.5,f32(variant))+13.*step(1.5,f32(variant));
      var wakeZ: f32 = q-0.27*s.y;
      power *= (1.-step(count,star-528.))*smoothstep(1.54,1.93,wakeZ)*(1.84+0.27*s.z);
      tint = mix(tint,honey,0.45*smoothstep(2.86,4.03,wakeZ));
    }
  `,
};
