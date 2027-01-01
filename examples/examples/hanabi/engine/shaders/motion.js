import { kinds, stages } from "../../fireworks/index.js";
import { breakShape } from "./burst.js";

// A recipe first assigns its stars and fuse. Determine the grain's release
// time before doing any integration, including for a seek into an old tail.
export const release = (groundOnly) => /* wgsl */ `
// Equal-area directions first, followed by irregular grain and shell-specific shaping.
var h: f32 = 1.0-2.0*spiral;
var angle: f32 = 2.39996323*star + noiseKey + (s.y-0.5)*0.086;
var dir: vec3f = vec3f(sqrt(max(0.,1.-h*h))*vec2f(cos(angle),sin(angle)),h);
dir = normalize(dir+(s-0.5)*0.087);
var speed: f32 = 1.0+(s.y-0.5)*0.103+(s.x-0.5)*0.046;
var delay: f32 = 0.026*s.y;
var life: f32 = model.w*(0.83+0.29*s.z);
var fadeStart: f32 = 0.73;
var coolingTail: f32 = 0.;
var strand: f32 = timing.y;
var tip: f32 = 1.0;
var scatter: f32 = 1.0;
var filament: f32 = 1.0;
var glitter: f32 = 1.0;
var handoff: vec3f = vec3f(0.);
var arrival: vec3f = vec3f(0.);
var flight: f32 = 0.;
var liftGain: f32 = 1.;
var paint: vec3f = primary;
var ash: vec3f = copper;
var splitFlash: bool = false;
var breakGain: f32 = 1.;
${stages("shape", groundOnly)}
${breakShape(groundOnly)}
${stages("fuse", groundOnly)}

// Use the local recipe after shell and pistil overrides. A pearl
// without a filament must stay a point even inside a long-tailed shell.
var sustain: f32 = smoothstep(0.63,1.46,strand)*smoothstep(0.21,0.86,filament);
if (ground!=0) { sustain *= 0.57; }
if (kind==${kinds.indexOf("waterfall")}) { sustain = 0.; }
// Widen the time sampled by the same splats. Limit long pendants:
// a slower cooling rate matters more there than a longer history.
strand += sustain*min(0.58,0.29*strand);
// Irregular burn rate and a slight turn as the star cools.
if (ground==0) {
  strand *= 0.64+0.63*s.y;
  gravity *= 0.87+0.32*s.x;
} else {
  // All launch sites share the ground elevation.
  base.y = 0.;
}
var elapsed: f32 = max(0.,age-delay);
var t: f32 = max(0.,elapsed-flight);
// A slot emits at fixed times. It can be reused only once the previous
// ember has gone dark. Seeking and pausing don't require simulation state.
var dt: f32 = 0.;
var history: f32 = 0.;
var chip: f32 = u.x;
var classic: bool = kind==${kinds.indexOf("waterfall")} && variant==0;
var strandHeat: f32 = 0.;
var stepTime: f32 = 0.;
var fill: f32 = 0.;
if (lane>1.5) {
  var slots: f32 = max(1.,floor((pool-1.-star)/stars)-1.);
  // Interleave the retained rows with the expendable rows. The prefix
  // has the original grain identities and samples the entire trail.
  var row: f32 = lane-2.;
  if (ground==0 && residueInfo.x>0.) {
    var keepRows: f32 = floor((residueInfo.x-1.-star)/stars)-1.;
    if (row<keepRows) {
      row = floor(row*slots/keepRows);
    } else {
      row = ceil((row-keepRows+1.)*slots/(slots-keepRows))-1.;
    }
  }
  // The bright spine is made of adjacent parcels of burning metal.
  // Pearls and flash effects without a filament remain point sources.
  if (!classic) {
    fill = smoothstep(0.19,0.83,filament)*smoothstep(0.30,1.18,strand);
  }
  var offsetTime: f32 = (row+0.84*u.z+0.51*(0.5-u.z)*fill)/slots;
  var release: f32 = elapsed/strand-offsetTime;
  history = fract(release);
  dt = history*strand;
  stepTime = strand/slots;
  var hotSpan: f32 = min(0.55*strand,0.55+0.62*s.y+0.81*smoothstep(2.4,4.3,strand));
  // Constant during one grain's lifetime, even after a random seek.
  // The next grain to use its slot gets a different diameter.
  chip = fract(u.x+0.754878*floor(release)+0.56984*noiseKey);
  fill *= 1.-smoothstep(0.64,0.97,chip);
  strandHeat = fill*(1.-smoothstep(0.21*hotSpan,hotSpan,dt));
}
var emission: f32 = elapsed-dt;
var q: f32 = max(0.,emission-flight);
// Only the moving head and its halo keep glowing after fuel runs out.
// Colour changes, release times and the independent grains use life.
var visibleLife: f32 = life;
if (lane<1.5) { visibleLife += coolingTail; }
// A secondary flash uses its own fuse even if its grain slot is idle.
if (splitFlash) { emission = t; }
`;

export const flight = (groundOnly) => /* wgsl */ `
// A detached grain keeps the colour of its star at the instant of release.
var phase: f32 = q/life;
var radial: f32 = exp(-drag*q);
var radialSpeed: f32 = reachScale*speed*radius*drag*radial;
var distanceOut: f32 = reachScale*speed*radius*(1.-radial);
var braking: f32 = 8.+6.*u.x;
// Smaller chips have a larger area/mass ratio. Large ones keep
// more of their parent's outward momentum as the spray separates.
if (!classic) {
  // Fresh grains share the wake. A minority of coarser flecks
  // separate sooner and continue as individual glowing particles.
  braking = mix(mix(16.4,6.85,chip),12.9+1.3*(s.y-0.5),fill);
}
var coast: f32 = (1.-exp(-braking*dt))/braking;
pos = base + handoff + dir * (distanceOut+radialSpeed*coast);

// Low batteries have different vertical throw and resistance.
// Keep their horizontal reach so adjacent fans still interlock.
var climb: f32 = clamp(0.96-0.054*gravity,0.46,0.93);
if (ground!=0 && flight==0.) { pos.y *= climb; }
// Integrate dv/dt = g - k*v. Aerial stars share gravity, with the
// shell profile controlling drag. Fine embers inherit the vertical
// velocity at emission and settle at a slower terminal speed.
// The historic profile field "gravity" describes the inertia of
// the stars. It changes resistance only. Acceleration is 9.81 m/s².
var k: f32 = clamp(1.08/(0.24+gravity*gravity),0.095,2.4);
if (ground!=0) { k = 0.11; }
// Small, slowly burning tips have a lower terminal speed. Acceleration
// is still g at rest, even during a six-second hanging crown.
if (residueInfo.y>0.) { k = max(k,0.30+0.10*s.y); }
var fallTime: f32 = (1.-exp(-k*q))/k;
var fallSpeed: f32 = g*fallTime;
var dustDrag: f32 = max(k+0.6,2.45+1.25*u.x);
if (!classic) { dustDrag = max(k+0.6,mix(3.68,2.17,chip)); }
var dustTime: f32 = (1.-exp(-dustDrag*dt))/dustDrag;
pos.y -= g*(q-fallTime)/k + fallSpeed*dustTime + g*(dt-dustTime)/dustDrag;

// In still air the burst expands around its launch axis. A detached
// grain picks up a light breeze from zero relative speed at release.
var advect: f32 = q-(1.-exp(-0.46*q))/0.46+dt-exp(-0.46*q)*dustTime;
if (ground!=0) {
  // Keep the original ground batteries and gold curtain.
  pos.x += (1.45+0.49*(s.z-0.5))*advect;
} else {
  pos.x += (0.16+0.08*(s.z-0.5))*(dt-dustTime);
  // Only explicitly wind-shaped shells use this extra deflection.
  advect *= 0.16;
}
var spread: f32 = scatter*dt*(0.63+0.12*dt)*(0.36+1.16*u.z);
if (!classic) {
  // Initial separation is a damped kick. Then lighter grains spread
  // in the turbulent wake, with no net wind added to the shell.
  spread = scatter*(1.58*coast+(dt-dustTime)*(1.19-0.62*chip))*(0.44+1.02*u.z);
}
pos += (u-0.5)*spread*vec3f(1.,0.64,1.)*(1.-0.81*strandHeat);
pos += vec3f(dir.y,0.,-dir.x)*(s.z-0.5)*0.48*(q-fallTime);
var extraVelocity: vec3f = vec3f(0.);
${stages("motion", groundOnly)}
`;
