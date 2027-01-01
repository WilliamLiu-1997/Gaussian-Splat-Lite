// A willow has a hot, thin leading thread. It breaks up into slower
// charcoal grains. Both use the existing emission history, with no frame
// accumulation. Bends and fluctuations stay fixed to the released fuel.
export const streamerFlight = /* wgsl */ `
    var lagW: f32 = 1.-radial;
    var swayW: vec3f = vec3f(-dir.z,0.21*(s.x-0.5),dir.x)*(0.132*(id-0.5)*radius);
    var turnW: vec3f = swayW*(2.*lagW*drag*radial);
    pos += swayW*lagW*lagW+turnW*coast;
    extraVelocity += turnW;
    // A gently varying wake accumulates along the strand as it sheds.
    // Young grains stay close to it. The older cinders peel away.
    var wakeW: f32 = 0.043*smoothstep(0.02,0.49,dt)+0.11*smoothstep(0.32,1.76,dt);
    pos += wakeW*vec3f(sin(9.7*q+id*31.),0.35*sin(5.1*q+star),cos(8.4*q+s.z*17.));
`;

export const streamerBurn = /* wgsl */ `
    var hotW: vec3f = mix(paint,vec3f(1.,0.94,0.82),0.74);
    if (lane<1.5) {
      tint = hotW;
      size *= 0.58;
      power *= 0.48;
    } else {
      // A long-burning carrier can still lose its white-hot surface in
      // short bursts. Keep enough cooler material for the trailing arc.
      var batchW: f32 = fract(5.11*s.x+2.19*s.z);
      var widthW: f32 = min(strand*0.57,0.82+0.76*s.y+0.98*batchW);
      var leadW: f32 = 1.-smoothstep(0.27*widthW,widthW,dt);
      var lumpW: f32 = sin(q*(11.3+4.9*s.x)+s.z*49.)+0.56*sin(31.*q+id*12.);
      var dustW: f32 = smoothstep(-0.74,0.52,lumpW);
      var frontW: f32 = (1.-smoothstep(0.65,1.,phase))*(0.73+0.27*dustW);
      frontW *= (0.64+0.73*chip)*(0.51+0.79*s.z);
      // Limit the bright pile-up where newly detached fuel still shares
      // the star's velocity, especially near the top of an arch.
      frontW *= (0.22+0.78*smoothstep(0.,0.21,dt))*
                (0.36+0.64*smoothstep(0.35,5.9,length(dir*radialSpeed+vec3f(0.,-fallSpeed,0.))));
      // Normalize by the actual sample density even at two million splats.
      var fluxW: f32 = 179./samples;
      var flakeW: f32 = (0.18+1.11*dustW)*(0.11+1.48*smoothstep(0.48,0.85,chip));
      var cinderW: f32 = power*min(1.,fluxW/0.095)*flakeW;
      power = mix(cinderW,(0.89+0.56*batchW)*fluxW*frontW,leadW);
      tint = mix(mix(tint,hotW,0.28),hotW,leadW);
      size = mix(0.75*size,(0.021+0.007*u.x)*scaleFactor,leadW);
    }
`;
