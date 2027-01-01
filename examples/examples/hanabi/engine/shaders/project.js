import { kinds } from "../../fireworks/index.js";
import { launchDepth } from "../../show/metres.js";
import { halfRow, mouth, pitch, spacing } from "../launch-sites.js";

export const groundProjection = /* wgsl */ `
// Map the base of each effect to the same physical opening as
// its ignition light. Preserve depth at the top of the rise.
var releaseG: f32 = max(0.34,flight);
// Use the release point and its velocity for detached sparks.
// Adjusting the entire trail by the current head offset lets its
// foot slide off the tube as the head clears the frame.
if (emission<releaseG && power>0.) {
  var pitchG: f32 = ${spacing};
  var rowG: f32 = ${pitch};
  var dxG: f32 = base.x*metres;
  var rackG: f32 = clamp(floor(dxG/rowG+0.5),-${halfRow}.,${halfRow}.)*rowG;
  var portG: f32 = clamp(floor((dxG-rackG)/pitchG+0.5),-5.,5.);
  if (kind==${kinds.indexOf("fan")}) {
    portG = (floor(star/10.)-5.)*(1.-2.*step(0.,origin.x));
  }
  var blendG: f32 = clamp(emission/releaseG,0.,1.);
  var carryG: f32 = 6.*blendG*(1.-blendG)*coast/releaseG;
  var weightG: f32 = 1.-smoothstep(0.,1.,blendG)-carryG;
  pos += vec3f(rackG+portG*pitchG-dxG,${mouth},${launchDepth.toFixed(1)}-base.z*metres)*(weightG/metres);
}
// Only grouped comet batteries lose light to both tube variation and
// fine-grain breakup. Keep the muzzle, cold ash and dense sprays subdued.
if (residueInfo.w>0.) {
  var sparseG: f32 = 1.-smoothstep(96.,240.,stars);
  var dimG: f32 = 1.-smoothstep(0.23,0.63,dot(paint,vec3f(0.29,0.56,0.15)));
  var gainG: f32 = (1.34+0.32*sparseG+0.32*dimG)*max(1.,0.82/max(0.47,exposure));
  var hotG: f32 = 1.-smoothstep(0.16,0.76,history);
  // Roll off the added light on already luminous tips before HDR blending.
  var extraG: f32 = (gainG-1.)*hotG*smoothstep(0.08,0.32,q);
  power *= 1.+extraG/(1.+0.50*power*exposure);
}
// Retire the old end of the spray before reusing a ground bank.
var retreatG: f32 = 0.58*dt/(0.84+dt);
power *= smoothstep(0.,0.24+0.12*s.y,timing.z-retreatG);
`;

export const aerialProjection = /* wgsl */ `
// Match a short shutter in 3D. The variance of a uniform sweep over
// distance L is L²/12. Rotate the long Gaussian axis along the velocity
// and keep its integrated energy, including when viewed end-on.
if (lane<1.5 && power>0.) {
  var velocity: vec3f = dir*radialSpeed + extraVelocity + vec3f(0.,-fallSpeed,0.);
  var sweep: vec3f = velocity*min(0.013,q);
  var length2: f32 = dot(sweep,sweep);
  if (length2>0.0004) {
    var axisV: vec3f = sweep/sqrt(length2);
    if (axisV.z<0.) { axisV = -axisV; }
    rotation = normalize(vec4f(-axisV.y,axisV.x,0.,1.+axisV.z));
    extentZ = sqrt(1.+length2/(12.*size*size));
    pos -= 0.5*sweep;
    power /= extentZ;
  }
}
if (lane>1.5 && residueInfo.x>0.) {
  // Keep all heads and halos unconditionally. Transfer the grain
  // density to the persistent prefix before the next shell breaks.
  var handover: f32 = 1.-smoothstep(0.,0.66,timing.z);
  var restored: f32 = min(5.,(pool-2.*stars)/max(1.,residueInfo.x-2.*stars));
  power *= mix(1.,restored*(1.-step(residueInfo.x,index)),handover);
}
if (forkSide!=0.) { power *= 0.5; }
power *= smoothstep(0.,3.,pos.y);
power *= clamp(radius*0.058,0.44,1.0);
// Star and halo share the same combustion clock. Never light an
// unburnt star: each family still owns its delays and extinction.
var flutter: f32 = sin((6.1+5.7*s.y)*q+star);
var fuelPatch: f32 = fract(11.37*s.z+5.23*s.y);
var burning: f32 = 0.42+0.94*smoothstep(0.14,0.81,fuelPatch);
power *= burning*(0.86+0.31*s.x+0.17*flutter);
if (lane<1.5) {
  if (lane<0.5) {
    // A pin of incandescent light sits inside a saturated halo.
    // Preserve rich blues and avoid whitening the whole sphere.
    var whiteHeat: f32 = smoothstep(1.32,4.2,power);
    tint = mix(tint,vec3f(1.,0.945,0.83),0.103*whiteHeat);
    power *= 1.23;
  } else {
    power *= 0.91;
  }
} else {
  // A small fraction of metal grains flare once while cooling.
  // Use grain age rather than the frame clock, so seeking is exact.
  var seedFlare: f32 = fract(23.17*u.x+17.53*u.z);
  var flashAge: f32 = (history-0.16-0.54*u.z)/(0.032+0.09*u.x);
  var flare: f32 = smoothstep(0.84,1.,seedFlare)*max(0.,1.-abs(flashAge));
  tint = mix(tint,vec3f(1.,0.87,0.61),0.36*flare);
  power *= (1.+2.75*flare)*(1.24-0.48*seedFlare);
  // Streaks in the hot section thin into separate embers as they cool.
  var cut: f32 = smoothstep(0.29,0.71,history);
  power *= mix(1.,0.24+2.27*step(0.70,u.x),cut);
}
`;
