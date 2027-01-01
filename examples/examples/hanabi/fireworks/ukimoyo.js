// A full chrysanthemum opens first. The concealed packets flower in its wake.
const budAge = "q-(1.43+0.43*s.z+0.15*s.x)";
export default {
  variants: ["浮花锦心", "浮环彩冠", "弧上簪花", "落英浮绣"],
  stars: 972,
  drag: 1.43,
  gravity: 1.03,
  life: 3.42,
  trail: 0.96,
  shape: `
    if (star<396.) {
      var z: f32 = (star+0.5)/198.-1.;
      dir = vec3f(sqrt(1.-z*z)*vec2f(cos(angle),sin(angle)),z);
      speed = 0.95+0.085*s.x;
      life = 1.52+0.27*s.z;
      ash = mix(honey,primary,0.43);
      if (variant==3) { dir.y += 0.17; gravity *= 1.5; strand *= 1.76; }
    } else {
      var pod: f32 = floor((star-396.)/48.);
      var a: f32 = pod*2.399963+noiseKey;
      var depth: f32 = (pod+0.5)/6.-1.;
      s.x = fract(0.754878*pod+0.013*noiseKey);
      s.z = fract(0.56984*pod+0.081*noiseKey);
      dir = vec3f(sqrt(1.-depth*depth)*vec2f(cos(a),sin(a)),depth);
      speed = 0.56;
      delay = 0.;
      if (variant==1) { dir = vec3f(cos(a),sin(a),depth*0.43+0.33*sin(a)); speed = 0.73+0.17*s.z; }
      if (variant==2) { dir = vec3f(depth,0.59-depth*depth,0.47*depth+0.38*cos(a)); speed = 0.91; }
      if (variant==3) { speed = 0.78; delay += 0.36*(1.-dir.y); }
      dir += vec3f(s.x-0.5,s.z-0.5,s.x-s.z)*0.122;
      life = model.w*(0.83+0.15*s.y);
      filament *= 0.35; strand *= 0.69;
      tip *= 1.16;
      paint = mix(secondary,heart,step(0.49,s.x));
      ash = paint*0.68;
    }
  `,
  motion: `
    var bud: f32 = ${budAge};
    if (star>=396. && bud>0.) {
      var z: f32 = (f32(u32(star-396.)%48u)+0.5)/24.-1.;
      var leaf: vec3f = vec3f(sqrt(1.-z*z)*vec2f(cos(angle),sin(angle)),z);
      if (variant==1) { leaf *= 0.78+0.15*s.x; }
      if (variant==2) { leaf *= 0.57+0.43*id; leaf.y += 0.23; }
      if (variant==3) { leaf.y = 0.63*leaf.y-0.71; }
      var jet: f32 = exp(-3.24*bud);
      var spreadU: f32 = 0.142+0.071*s.z+0.042*s.y;
      pos += leaf*radius*spreadU*(1.-jet+3.24*jet*coast*smoothstep(0.,0.055,bud));
    }
  `,
  burn: `
    if (star>=396.) {
      var bloomU: f32 = ${budAge};
      power *= smoothstep(0.,0.112,bloomU)*(1.12-0.44*smoothstep(0.62,1.31,bloomU));
      tint = mix(tint,honey,0.43*smoothstep(0.48,1.1,bloomU)*id);
    }
  `,
};
