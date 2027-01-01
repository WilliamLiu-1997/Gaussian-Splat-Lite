// Irregular bundles of dense sparks following a few large bending arms.
export default {
  variants: ["金棕榈", "椰冠", "鱼尾棕", "旋叶"],
  stars: 204,
  drag: 1.02,
  gravity: 1.95,
  life: 3.17,
  trail: 2.24,
  shape: `
    var ribP: f32 = floor(star/12.);
    var biasP: f32 = fract(sin(ribP*54.71+noiseKey)*359.8)-0.5;
    var a: f32 = ribP*2.4 + noiseKey+0.39*biasP;
    dir = normalize(vec3f(cos(a),0.31+1.03*sin(a*4.72),sin(a))+(s-0.5)*0.063);
    speed = 0.83+0.12*cos(a*2.3)+0.13*s.x;
    tip *= 1.09; scatter *= 1.05;
    ash = mix(copper,primary,0.18);
    glitter = 1.4;
    if (variant==1) {
      dir = normalize(vec3f(cos(a),0.39+0.31*sin(a*3.)+0.32*biasP,sin(a))+(s-0.5)*0.08);
      gravity *= 1.64; strand *= 1.36;
    }
    if (variant==2) { speed *= 0.89; strand *= 0.76; }
    if (variant==3) { dir.y += 0.17; speed *= 0.71+0.27*s.z; }
  `,
  motion: `
    if (variant==2) {
      var fork: f32 = f32(u32(star)%3u)-1.;
      pos += vec3f(-dir.y,dir.x,0.)*radius*fork*0.17*smoothstep(0.74,1.91,q);
    }
    if (variant==3) { pos += vec3f(-dir.z,0.,dir.x)*radius*(0.23+0.19*s.x)*smoothstep(0.35,2.1,q); }
  `,
  burn: `tint = mix(tint,secondary,hot*smoothstep(0.43,0.75,phase));`,
};
