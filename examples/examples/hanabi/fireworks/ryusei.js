// Shooting stars hidden in a full-sized break. A group of five small points
// carries the velocity of one star until it sheds its stream of satellites.
const release = "0.74+0.24*s.z+0.27*dir.y";
export default {
  variants: ["蓝芯流星菊", "银星侧分", "锦冠飞星", "银龙星雨"],
  stars: 1320,
  drag: 1.31,
  gravity: 1.43,
  life: 3.54,
  trail: 1.64,
  shape: `
    if(star<720.) {
      // The last 600 indices belong to the later split. Cover both poles here.
      var poleR: f32 = (star+0.5)/360.-1.;
      dir = vec3f(sqrt(1.-poleR*poleR)*vec2f(cos(angle),sin(angle)),poleR);
      speed = 0.981+0.038*s.y;
      life = model.w*(0.955+0.065*s.x);
      strand *= 1.14;
      ash = mix(primary,copper,0.63);
      if(variant==1) { speed *= 0.54; paint=secondary; strand*=0.38; }
      if(variant==2) { gravity *= 1.7; glitter *= 1.8; strand *= 1.37; }
      if(variant==3) { speed *= 0.85; ash=vec3f(0.89,0.96,1.); }
    } else {
      var flock: f32 = floor((star-720.)/5.);
      s = fract(vec3f(0.755,0.613,0.443)*flock+noiseKey*0.0131);
      var bearing: f32 = flock*2.39996+noiseKey;
      var alt: f32 = (flock+0.5)/60.-1.;
      var rimR: f32 = sqrt(max(0.,1.-alt*alt));
      dir = vec3f(rimR*cos(bearing),alt,rimR*sin(bearing));
      speed = 0.34+0.085*s.z;
      if(variant==1) {
        speed = 0.62+0.18*s.y;
      }
      if(variant==2) { speed += 0.17; dir.y = 0.18+0.83*alt; }
      if(variant==3) { speed = 0.66+0.27*s.y; dir.y = 0.26+0.51*alt; }
      strand = 0.81;
      delay = 0.024*s.x;
      life = model.w*(0.89+0.14*s.x);
      paint=secondary; ash=secondary*0.68;
    }
  `,
  motion: `
    if(star>=720.) {
      var splitTime: f32 = max(0.,q-(${release}));
      var finger: f32 = f32(u32(star)%5u)-2.+0.36*(id-0.5);
      var tangent: vec3f = normalize(vec3f(-dir.z,0.,dir.x));
      var jet: vec3f = dir*(0.18+0.1*id)+tangent*0.061*finger;
      if(variant==1) { jet = 0.344*tangent+dir*0.076*finger; }
      if(variant==2) { jet.y -= 0.19+0.135*s.x; }
      if(variant==3) { jet = vec3f(0.07*finger,-0.44+0.35*s.y,0.18*dir.z); }
      var brake: f32 = exp(-1.83*splitTime);
      pos += jet*radius*(1.-brake+1.83*brake*coast*smoothstep(0.,0.055,splitTime));
      paint = mix(paint,heart,smoothstep(0.04,0.43,splitTime)*step(0.5,abs(finger)));
    }
  `,
  burn: `
    if(star>=720.) {
      var detached: f32 = smoothstep(-0.03,0.18,q-(${release}));
      power *= mix(1.-step(0.5,f32(u32(star)%5u)),1.19,detached);
    }
  `,
};
