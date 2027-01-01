// Hiroshima silver whistles and Omagari 2020, no. 2 青銀乱芯虹色グラデーション.
// The inner and outer fires each span a complete sphere. Their colours
// evolve along the path of each star, independent of camera orientation.
export default {
  variants: ["银笛飞旋", "虹彩蓝银芯"],
  stars: 736,
  drag: 1.23,
  gravity: 1.59,
  life: 3.42,
  trail: 1.34,
  profiles: {
    1: {
      silverTrace: true,
      stars: 408,
      drag: 1.9,
      gravity: 2.09,
      life: 2.22,
      trail: 0.87,
    },
  },
  shape: `
    if(variant==0){
      var unitP: f32 = floor(star/8.);
      var altP: f32 = (unitP+0.5)/46.-1.;
      var azP: f32 = 2.39996*unitP+noiseKey;
      s.x = fract(0.7548776*unitP);
      s.z = fract(0.5698403*unitP+noiseKey*0.0031);
      dir = vec3f(vec2f(cos(azP),sin(azP))*sqrt(1.-altP*altP),altP);
      speed = 0.73+0.32*s.x;
      delay = 0.033*s.z;
      life = 2.04+0.67*s.z;
      paint = mix(primary,secondary,0.19*s.y); ash = mix(primary,honey,0.24);
      strand *= 0.65;
    } else {
      var shellP: f32 = 1.-step(256.,star);
      var yP: f32 = mix((star-255.5)/76.,(star+0.5)/128.,shellP)-1.;
      var rimP: f32 = sqrt(max(0.,1.-yP*yP));
      var turnP: f32 = 2.39996323*star+noiseKey+0.072*(s.x-0.5);
      dir = normalize(vec3f(rimP*cos(turnP),yP,rimP*sin(turnP))+(s-0.5)*0.034);
      dir.y = (0.91-0.086*shellP)*dir.y+0.064;
      speed = mix(0.428+0.147*s.y,1.044+0.103*s.y,shellP);
      // A few long streamers escape the outer edge near its shoulder.
      speed += 0.148*step(0.906,s.z)*shellP*(1.-smoothstep(0.15,0.46,abs(yP)));
      gravity *= 0.68+0.32*shellP;
      delay = 0.023*s.z+0.043*(1.-shellP);
      life = 2.06+0.16*s.z-0.12*(1.-shellP);
      fadeStart = 0.77;
      scatter *= 0.37; glitter *= 1.52;
      paint = mix(vec3f(0.012,0.104,1.),vec3f(0.87,0.95,1.),step(0.63,id));
      ash = paint;
    }
  `,
  motion: `
    if(variant==0) {
      var twistP: f32 = (1.-2.*step(0.5,s.x))*(9.4+5.31*s.z);
      var timeP: f32 = q+coast;
      var swivelP: f32 = timeP*twistP+6.28*s.x;
      var tangentP: vec3f = normalize(vec3f(-dir.y,dir.x,0.));
      var armP: vec3f = tangentP*cos(swivelP)+cross(dir,tangentP)*sin(swivelP);
      pos += armP*radius*(0.039+0.046*s.x+0.016*s.y)*smoothstep(0.31,0.93,timeP);
      tip *= 1.35;
    } else if (star<256.) {
      // Warm ignition, randomly interleaved colour changes and a final
      // blush on the tips. Angular neighbours cross without broad stripes.
      var hueP: f32 = fract(id+0.27*dir.y-0.12*dir.x);
      var greenP: vec3f = vec3f(0.12,0.98,0.52);
      var roseP: vec3f = vec3f(1.,0.082,0.28);
      var iceP: vec3f = vec3f(0.28,0.74,1.);
      var bandP: vec3f = mix(honey,roseP,step(0.25,hueP));
      bandP = mix(bandP,greenP,step(0.46,hueP));
      bandP = mix(bandP,iceP,step(0.75,hueP));
      var secondP: vec3f = mix(roseP,greenP,step(0.5,s.z));
      secondP = mix(secondP,honey,step(0.76,id));
      var progressP: f32 = q+0.26*(s.x-0.5);
      paint = mix(vec3f(1.,0.41,0.19),bandP,smoothstep(0.09,0.52,progressP));
      paint = mix(paint,secondP,smoothstep(0.52,0.96,progressP));
      paint = mix(paint,roseP,smoothstep(1.24,1.64,progressP)*s.y);
      ash = mix(paint,honey,0.56);
    }
  `,
  burn: `
    if(variant==0){
      var plumeP: f32 = 1.-step(0.5,f32(u32(star)%8u));
      power *= mix(0.19,1.54,plumeP);
    } else {
      var insideP: f32 = step(256.,star);
      // Render the live coloured star and the grains it has actually shed.
      // The silver core leaves fewer sparks than the outer streamers.
      if (lane>1.5) {
        power *= mix(1.,0.36,insideP)*smoothstep(0.,0.12,q);
      }
      if (insideP>0.) {
        tint = mix(tint,vec3f(0.85,0.91,1.),smoothstep(0.51,1.06,q)*0.72);
      }
      power *= 1.-smoothstep(1.87,2.21,t+0.42*dt);
    }
  `,
};
