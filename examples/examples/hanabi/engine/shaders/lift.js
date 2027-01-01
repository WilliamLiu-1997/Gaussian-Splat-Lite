import { risingEffects } from "../../fireworks/nobori.js";
import { u as ascentDrag, riseGain, riseNorm } from "../../show/metres.js";

// Reserve two flights per aerial bank. An active flight can change slots
// when a different shell breaks. Its random grains use local indices.
export const flightSlots = 2450;
export const reserved = 3 + 2 * flightSlots;

export const lift = /* wgsl */ `
liftIndex = f32(grainId);
var lift: vec4f = targetA;
var liftStyle: vec4f = styleA;
var flightInfo: vec4f = infoA;
var socketL: vec2f = sockets.xy;
if (index>=pool+${flightSlots + 3}.) {
  lift = targetB; liftStyle = styleB; flightInfo = infoB; socketL = sockets.zw;
}
// The first four slots include the muzzle flash even on a dark ascent.
if (lift.w>=0. && (liftIndex<4. || liftStyle.x>=0.15)) {
  var liftDuration: f32 = flightInfo.x;
  var liftExposure: f32 = flightInfo.y;
  var ornament: i32 = i32(flightInfo.z);
  // Only the flight signature follows a rising shell through both
  // slots. Scramble its grain sequence without touching the head.
  if (liftIndex>=4.) {
    u = fract(u+liftStyle.zwz*vec3f(0.577,0.371,0.193));
  }
  var p: f32 = max(0.,lift.w);
  var a: f32 = p;
  if (liftIndex>=4.) { a = (liftIndex-4.+u.z)/${flightSlots - 4}.; }
  var dt: f32 = max(0.,p-a)*liftDuration;
  // Linear drag under gravity. The height derivative reaches zero
  // exactly at the break and the horizontal velocity decays smoothly.
  var gammaL: f32 = ${ascentDrag};
  var gainL: f32 = ${riseGain};
  var normL: f32 = ${riseNorm};
  var coastL: f32 = 1.-exp(-gammaL*a);
  var arc: f32 = (gainL*coastL-gammaL*a)/normL;
  var alongL: f32 = gainL*coastL/(gainL-1.);
  var windL: vec2f = liftStyle.zw/metres;
  lift = vec4f(lift.xyz / metres,lift.w);
  var tubeL: vec3f = vec3f(socketL.x,flightInfo.w,socketL.y)/metres;
  var acrossL: vec2f = mix(tubeL.xz,lift.xz,alongL)+windL*(a-alongL);
  pos = vec3f(acrossL.x,mix(tubeL.y,lift.y,arc),acrossL.y);
  // Fast, small grains decelerate almost immediately. A few heavier
  // flecks coast and separate before cooling. Never accumulate frames.
  var fleckL: f32 = u.y*u.y;
  var brakeL: f32 = 13.1-6.3*fleckL;
  var slipL: f32 = (1.-exp(-brakeL*dt))/brakeL;
  var velL: f32 = gammaL*(gainL*(1.-coastL)-1.)/(normL*liftDuration);
  var sideL: f32 = gammaL*gainL*(1.-coastL)/(gainL-1.);
  var velSideL: vec2f = ((lift.xz-tubeL.xz-windL)*sideL+windL)/liftDuration;
  pos += vec3f(velSideL.x,(lift.y-tubeL.y)*velL,velSideL.y)*((0.08+0.16*fleckL)*slipL);
  pos.y -= g*(dt-slipL)/brakeL;
  pos += (u-0.5)*slipL*(1.+1.6*dt);
  // Evaluate the burn at release, not the current head position. The
  // flight signature stays with this shell across a bank hand-off.
  var traceL: f32 = step(0.15,liftStyle.x);
  var heat: f32 = 1.-smoothstep(liftStyle.y*mix(0.39,0.66,traceL),liftStyle.y,a);
  var tickL: f32 = a*liftDuration*(0.92+0.17*fract(0.31*liftStyle.w));
  var glintL: f32 = sin(tickL*13.7+liftStyle.w)+0.51*sin(tickL*32.3+liftStyle.z);
  var flicker: f32 = 0.84+0.11*glintL;
  // Short isolated glints for a stray spark. A designed tracer burns
  // through the gaps but sheds its coarser grains in little groups.
  heat *= mix(smoothstep(0.34,1.22,glintL),1.,traceL);
  var sheddingL: f32 = 0.27+1.15*smoothstep(-0.78,0.97,glintL);
  intensity = liftExposure*liftStyle.x;
  size = 0.019+0.021*u.z+0.008*fleckL;
  var emberL: f32 = exp(-dt*mix(10.7,3.76,fleckL))*(1.-smoothstep(0.46,0.94,dt));
  power = 0.36*traceL*sheddingL*emberL*fleckL*fleckL*heat*flicker*step(a,p);
  tint = mix(copper,honey,exp(-6.4*dt));
  if (liftIndex<2.) {
    size = mix(0.091,0.233,liftIndex)*(0.87+0.46*liftStyle.x);
    power = mix(1.46,0.062,liftIndex)*heat*flicker;
    tint=vec3f(1.,0.52,0.18);
  } else if (liftIndex<4.) {
    pos = tubeL;
    intensity = liftExposure*(0.098+0.38*liftStyle.x);
    size = mix(0.19,0.46,liftIndex-2.);
    power = mix(1.32,0.086,liftIndex-2.)*exp(-24.*p*liftDuration);
    tint = copper;
  }
  if (ornament==4 && (liftIndex<2. || liftIndex>=4.)) {
    tint = mix(vec3f(0.92,0.95,1.),honey,0.39*min(1.,dt*5.));
    if (liftIndex>=4.) {
      power = 0.45*sheddingL*emberL*fleckL*u.y*heat*flicker*step(a,p);
    }
  }
  ${risingEffects}
}
`;
