// A carrier opens into a directional spray. Both the displacement and the
// light use the age at emission, including on a grain left behind the break.
const forkClock = `
    var sprout: f32 = q-(0.61+0.42*s.z);
    if (variant==3) { sprout -= 0.32*(dir.y+1.); }
`;

export default {
  variants: ["蜂羽小割", "双翅小割", "垂藤花穗", "追开孔雀"],
  stars: 576,
  drag: 1.56,
  gravity: 1.25,
  life: 2.93,
  trail: 1.06,
  shape: `
    // All 36 stars in a spray travel as one until their common fuse burns out.
    var pod: f32 = floor(star/36.);
    var az: f32 = pod*2.399963+noiseKey+0.085*sin(4.73*pod+noiseKey);
    var z: f32 = (pod+0.5)/8.-1.;
    dir = vec3f(sqrt(1.-z*z)*vec2f(cos(az),sin(az)),z);
    s.x = fract(0.754878*pod+0.037*noiseKey);
    s.z = fract(0.56984*pod+0.081*noiseKey);
    delay = 0.023*s.x;
    speed = 0.53+0.161*s.x;
    life = model.w*(0.87+0.17*s.y);
    if (variant==2) {
      speed *= 1.15;
      gravity *= 1.35;
      strand *= 1.45;
    }
    if (variant==3) { life += 0.32*(dir.y+1.); }
    paint = mix(honey,vec3f(1.,0.86,0.57),s.x);
    ash = copper;
    scatter *= 1.25;
  `,
  motion: `
    ${forkClock}
    if (sprout>0.) {
      // An orthonormal plane at each tip, rolled independently in 3D.
      var tangent: vec3f = normalize(vec3f(-dir.y,dir.x,0.));
      var roll: f32 = 5.97*(s.x-0.5);
      var across: vec3f = tangent*cos(roll)+cross(dir,tangent)*sin(roll);
      var normalAxis: vec3f = cross(dir,across);
      var wing: f32 = (f32(u32(star)%36u)+s.y)/18.-1.;
      var spreadAngle: f32 = 0.93*wing;
      var thickness: f32 = 0.34*(id-0.5);
      var thrust: f32 = 0.26+0.146*s.y;
      paint = mix(primary,secondary,step(0.53,s.z));
      if (variant==1) {
        spreadAngle = (0.34+0.18*s.y)*sign(wing)+0.59*wing;
        paint = mix(primary,secondary,step(0.,wing));
      }
      var spray: vec3f = dir*cos(spreadAngle)+across*sin(spreadAngle)+normalAxis*thickness;
      if (variant==2) {
        spray = dir*0.31+across*(0.39*wing)+normalAxis*thickness-vec3f(0.,0.91,0.);
        thrust *= 0.72+0.47*id;
        paint = mix(primary,heart,smoothstep(0.32,0.9,sprout));
      }
      if (variant==3) {
        var arc: f32 = wing*1.62;
        spray = dir*0.61+0.78*(across*sin(arc)+normalAxis*cos(arc));
        paint = mix(primary,secondary,smoothstep(0.51,0.62,abs(wing)));
      }
      // Add only the secondary impulse. The moving carrier already supplies
      // its velocity, gravity and wind. Detached grains inherit both speeds.
      var jet: f32 = exp(-2.68*sprout);
      pos += spray*radius*thrust*(1.-jet+2.68*jet*coast*smoothstep(0.,0.051,sprout));
      ash = mix(copper,paint,0.76);
    }
  `,
  burn: `
    ${forkClock}
    // Before separation the 36 co-located tips read as a single soft comet.
    var opened: f32 = smoothstep(0.,0.105,sprout);
    if (lane<1.5) {
      size *= mix(1.58,0.92,opened);
      power *= mix(0.051,0.97,opened);
    } else {
      power *= mix(0.046,1.08,opened);
    }
  `,
};
