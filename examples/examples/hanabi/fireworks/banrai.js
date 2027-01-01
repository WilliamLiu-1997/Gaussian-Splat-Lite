// Hana-banrai: dark carriers, then one volley of white, short-lived flowers.
const fuse = "(0.655+0.065*s.z)";
const bloomAge = `q-${fuse}`;
export default {
  variants: ["白花万雷", "三叠雷云", "斜挂银雷", "众星拱雷"],
  stars: 660,
  drag: 1.87,
  gravity: 1.16,
  life: 2.31,
  trail: 0.52,
  firelight({ variant }, t) {
    // A darker carrier, then a short scattered flash. Oblique salutes
    // take longer to traverse the sky than the other three patterns.
    const lead = variant === 2 ? 0.17 : 0;
    const peak = 1 - Math.min(1, Math.abs(t - 0.715 - lead) / (0.095 + lead));
    const bloom = Math.min(1, Math.max(0, (t - 0.655) / (0.07 + 2 * lead)));
    return { gain: 0.08 + 0.92 * bloom + 1.9 * peak, ink: [1, 0.96, 0.9] };
  },
  shape: `
    breakGain = 0.22;
    splitFlash = (lane==2. || lane==3.) && u32(star)%30u==0u;
    var pack: f32 = floor(star/30.);
    var a: f32 = pack*2.399963+noiseKey;
    var z: f32 = (pack+0.5)/11.-1.;
    s.x = fract(0.754878*pack+0.013*noiseKey);
    s.z = fract(0.56984*pack+0.081*noiseKey);
    dir = vec3f(sqrt(1.-z*z)*vec2f(cos(a),sin(a)),z);
    speed = 0.76+0.12*s.x;
    delay = 0.;
    if (variant==1) {
      var axis: f32 = f32(u32(pack)%3u)*2.094395+0.43;
      dir = 0.39*dir+vec3f(cos(axis),sin(axis),0.57*cos(axis))*0.68;
    }
    if (variant==2) { dir = vec3f(1.16*z,0.55*z+0.33*sin(a),0.52*z+0.39*cos(a)); delay += 0.17*(1.+z); }
    if (variant==3) {
      speed = 0.95;
      if (pack<5.) { speed = 0.063; }
    }
    // The carrier's flight ends where the silver stars ignite.
    life = ${fuse}+1.5+0.18*(id-0.5);
    fadeStart = 0.81;
    paint = mix(vec3f(1.,0.94,0.86),primary,0.13);
    ash = mix(vec3f(0.78,0.85,1.),secondary,0.19);
    tip *= 0.81;
  `,
  motion: `
    var burst: f32 = ${bloomAge};
    if (burst>0.) {
      var reach: f32 = 0.102+0.086*s.y+0.032*s.z+0.04*id;
      if (variant==3 && star<150.) { reach *= 2.56; }
      var jet: f32 = exp(-4.35*burst);
      var depth: f32 = (f32(u32(star)%30u)+0.5)/15.-1.;
      var ray: vec3f = vec3f(sqrt(1.-depth*depth)*vec2f(cos(angle+0.38*id),sin(angle+0.38*id)),depth);
      extraVelocity = ray*(radius*reach*4.35*jet);
      pos += ray*radius*reach*(1.-jet)+extraVelocity*coast*smoothstep(0.,0.034,burst);
    }
  `,
  burn: `
    // Reserve two grain slots per carrier for a tight flash and its glow.
    // Anchor both to the 3D split point, independent of the grain clock.
    if (splitFlash) {
      q = ${fuse};
      history = 0.;
      var ageB: f32 = t-q;
      var fallB: f32 = (1.-exp(-k*q))/k;
      pos = base+dir*(speed*radius*(1.-exp(-drag*q)));
      pos.y -= g*(q-fallB)/k;
      pos += vec3f(dir.y,0.,-dir.x)*(s.z-0.5)*0.48*(q-fallB);
      size = radius*mix(0.009,0.028,lane-2.);
      power = mix(5.1,0.38,lane-2.)*smoothstep(0.,0.009,ageB)*(1.-smoothstep(0.009,0.096,ageB));
      if (variant==3 && star<150.) { power *= 0.42; }
      tint = vec3f(1.,0.91,0.77);
    } else {
      var lightAge: f32 = max(0.,${bloomAge});
      power *= smoothstep(0.,0.041,lightAge)*(0.36+1.64*exp(-3.25*lightAge));
    }
  `,
};
