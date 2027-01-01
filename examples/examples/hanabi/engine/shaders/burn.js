import { kinds, stages } from "../../fireworks/index.js";

// Evaluate the fuel at release and let each detached grain cool independently.
export const burn = (groundOnly) => /* wgsl */ `
// Fast incandescent head, darkening carbon tail, and fine intermittent sparks.
var cooling: f32 = 8.9;
if (!classic) { cooling = mix(14.6,5.84,chip); }
var hot: f32 = exp(-dt*cooling);
tint = mix(ash,paint,hot);
var fade: f32 = 1.-smoothstep(fadeStart*life,visibleLife,t);
var scaleFactor: f32 = clamp(pow(radius/27.,0.56),0.41,1.12);
if (ground==0) {
  scaleFactor = clamp(pow(radius/26.,0.46),0.56,1.62);
}
var variation: f32 = 0.63+0.66*s.y;
if (lane < 1.5) {
  size = mix(0.078,0.21,lane)*tip*scaleFactor*variation;
  power = mix(2.29,0.118,lane)*variation*fade;
  tint = paint;
} else {
  // Detached grains cool at different rates. Keep the classic curtain unchanged.
  var scint: f32 = 1.04+0.33*sin((8.4+8.1*u.z)*t+32.*u.x+12.*u.y);
  if(kind==${kinds.indexOf("waterfall")}) {
    var curtain: f32 = sin(28.*t+32.*u.x+12.*u.y);
    scint = 0.45+1.33*curtain*curtain;
  }
  var grain: f32 = pow(u.y,5.) * scint;
  var embers: f32 = 0.174 + 2.61*grain*glitter;
  var energy: f32 = mix(embers,0.71+0.69*u.y,hot);
  var spacing: f32 = clamp(179./samples,0.095,1.65);
  size = (0.02 + 0.027*u.x + 0.016*hot)*scaleFactor;
  // Flecks are born on a fixed clock. Carbon grains continue burning
  // behind the head and die at different times, before slot recycling.
  var fuel: f32 = (1.-history)*exp(-0.84*dt);
  var lasting: f32 = sustain*smoothstep(0.13,0.85,chip);
  var spent: f32 = smoothstep(0.19+0.18*chip,0.72+0.28*chip,history);
  var coal: f32 = (1.-spent)*exp(-(0.76-0.53*chip)*dt);
  fuel = mix(fuel,coal,lasting);
  power = filament*spacing*energy*(0.62+0.18*exp(-8.*dt))*fuel;
  // Taper only the last emission. Cooling along the trail is applied
  // after the recipe, including any white-hot streamer it adds.
  power *= 1.-smoothstep(max(fadeStart*life,life-0.24),life,q);
  // Old particles wink separately as the glowing surface flakes off.
  var coalAge: f32 = smoothstep(0.15,0.62,dt)*lasting;
  var pulseT: f32 = sin(12.4*dt+41.*u.z+7.*chip);
  power *= 1.+coalAge*(0.12+0.31*pulseT);
  size *= 1.+0.14*coalAge;
  // Spend less energy at the crowded origin of a long tail.
  power *= 1.-0.19*sustain*(1.-smoothstep(0.15,1.06,dt));
  if (u.y>0.95) { size *= 1.33; }
  if (!classic) {
    // Thermal inertia and drag follow the same diameter. Keep the
    // short blue and green tips separate from the carbon afterglow.
    var cold: f32 = smoothstep(0.,0.47+1.12*chip,dt);
    var carbon: f32 = smoothstep(0.16,0.69,ash.r-ash.b);
    var fine: f32 = cold*(1.-chip);
    size *= 1.01+0.16*(chip-0.5)-0.22*fine;
    power *= (1.06-0.69*fine)*(0.93+0.18*chip);
    tint *= vec3f(1.,1.-0.19*cold*carbon,1.-0.32*cold*carbon);
  }
}
${stages("burn", groundOnly)}
// The oldest end of the trail burns out first. dt is the age of this
// grain, not distance from the launch site (a path can turn back).
if (lane>1.5 && !splitFlash) {
  var linger: f32 = min(strand,0.46+0.58*sustain+0.24*chip+0.46*residueInfo.y);
  power *= 1.-smoothstep(life-0.32*linger,life+linger,t+0.42*dt);
}
power *= burnGain*(1.-0.92*attrition*smoothstep(0.38,0.91,phase));
if (forkSide!=0.) {
  // Two smaller grains share the parent's energy, recoil in opposite
  // directions, briefly flare, then lose heat at different rates.
  var splitAge: f32 = max(0.,dt-(0.065+0.19*chip));
  var recoil: f32 = (1.-exp(-4.6*splitAge))/4.6;
  var axisChip: vec3f = vec3f(u.z-0.49,u.x-0.51,u.y-0.5);
  pos += forkSide*recoil*(2.4+2.2*chip)*axisChip;
  var cracked: f32 = smoothstep(0.,0.043,splitAge);
  var flareChip: f32 = cracked*exp(-12.*splitAge);
  var coolChip: f32 = 1.-exp(-(1.7+0.74*forkSide)*splitAge);
  power *= (1.+1.97*flareChip-0.38*coolChip)*(1.-0.33*cracked);
  size *= 1.-0.2*cracked;
  tint = mix(tint,vec3f(1.,0.88,0.59),0.68*flareChip);
  tint *= vec3f(1.,1.-0.32*coolChip,1.-0.61*coolChip);
}
// Wheel and waterfall stars leave the same ground plane as the fans.
// The time and position of each grain stay continuous across the apex.
if (flight>0. && emission<flight) {
  var f: f32 = clamp(emission/flight,0.,1.);
  var rise: f32 = f*(2.-f);
  pos = base+handoff*rise+arrival*(flight*f*(f-1.));
  pos += (handoff*(2.*(1.-f)/flight)+arrival*(2.*f-1.))*coast;
  pos += (u-0.5)*dt*0.45;
  size = 0.032+0.014*u.z;
  power = 0.036*exp(-8.5*dt)*clamp(110./samples,0.2,1.5);
  if (lane<1.5) {
    size = mix(0.063,0.13,lane)*scaleFactor;
    power = mix(0.71,0.044,lane)*(0.68+0.5*s.y);
  }
  // Only a few individual carriers are visible on the way up.
  power *= liftGain*(0.009+0.28*pow(s.z,8.))*(1.-0.91*smoothstep(0.13,0.97,f));
  tint = mix(copper,honey,0.42*s.x);
}
if (ground!=0 && flight==0.) {
  // In a fan or mine, the incandescent spray itself is the effect.
  // Keep the first metres of its path much fainter than the open spray.
  power *= (0.065+0.935*smoothstep(0.,0.24+0.21*s.z,q))*(0.55+0.36*s.x);
  // Hot comets shed small clusters rather than a uniform ribbon.
  // Modulation follows release time, so the breaks travel with them.
  if (lane>1.5 && sustain>0.) {
    var flickG: f32 = sin(19.*q+0.15*noiseKey+4.*dir.x)+0.48*sin(37.*q+5.*dir.z);
    power *= 1.+sustain*(0.48*flickG-0.11);
  }
}
if (!classic && power>0. && emission>=flight) {
  if (lane<1.5) {
    // Concentrate the bright tip. Reduce the coloured halo without
    // changing the silhouette, flight or fuse of the star.
    size *= mix(0.69,0.76,lane);
    // Pearls and strobes have little burning material behind them.
    // Restore more of their light in the core, preserving the dark gaps.
    var pearlWeight: f32 = 1.-smoothstep(0.16,0.64,filament);
    if (lane<0.5) {
      power *= 1.52+0.34*pearlWeight;
      opacityHeadroom = 0.64+0.24*pearlWeight;
    } else {
      power *= 0.60+0.19*pearlWeight;
    }
  } else {
    // Correlated patches of fuel move with the release, never with the
    // camera or frame number. The lit strand frays into dimmer dust.
    var rough: f32 = sin(q*(17.4+8.1*s.x)+31.*s.z)+0.59*sin(42.1*q+star);
    var heatBand: f32 = smoothstep(-1.13,0.93,rough);
    var mass: f32 = smoothstep(0.26,0.89,chip);
    var fleck: f32 = 0.34+0.66*mass+0.31*heatBand;
    var spine: f32 = 0.55+0.77*heatBand;
    // A dense continuous filament already adds hundreds of overlapping
    // samples. Give the separated sparks more headroom than the thread.
    power *= mix(fleck,spine,strandHeat)*mix(1.25,1.04,strandHeat);
    opacityHeadroom = 0.22*(1.-0.64*strandHeat);
    size *= mix(0.81+0.09*mass,0.63,strandHeat);
    tint = mix(tint,vec3f(1.,0.90,0.73),strandHeat*(0.09+0.12*heatBand));
    if (strandHeat>0.01) {
      // Differentiate the ballistic path by release time at a fixed
      // instant. The resulting tangent describes one piece of burning
      // fuel, independent of frame rate and camera motion.
      var tangent: vec3f = dir*(radialSpeed*(braking-drag)*coast);
      tangent.y -= fallSpeed*(dustDrag-k)*dustTime;
      var norm2: f32 = dot(tangent,tangent);
      if (norm2>0.0001) {
        var tangentLength: f32 = sqrt(norm2);
        var axisT: vec3f = tangent/tangentLength;
        if (axisT.z<0.) { axisT = -axisT; }
        rotation = normalize(vec4f(-axisT.y,axisT.x,0.,1.+axisT.z));
        var gap: f32 = min(0.51,1.36*stepTime*tangentLength)*strandHeat;
        extentZ = sqrt(1.+gap*gap/(12.*size*size));
        power *= (1.+0.27*strandHeat)/(1.+0.55*(extentZ-1.));
      }
    }
  }
}
`;
