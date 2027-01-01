import { gravity as earthG, unit } from "../../show/metres.js";
import { smokeAttenuation } from "../smoke-transport.js";
import { burn } from "./burn.js";
import { flightSlots, lift } from "./lift.js";
import { flight, release } from "./motion.js";
import { aerialProjection, groundProjection } from "./project.js";

const flash = /* wgsl */ `
pos=base;
size=radius*mix(mix(0.025,0.082,liftIndex),0.24,step(2.,liftIndex))*(0.74+min(age,0.38));
// A sharp ignition and a softer envelope in the expanding gas.
// All slots in the same break share the same deterministic fuse.
var decay: f32 = 14.6+4.7*fract(noiseKey*0.381966);
power=breakGain*mix(mix(10.,1.95,liftIndex),0.37,step(2.,liftIndex))*exp(-age*decay);
power *= 1.-smoothstep(0.20,0.38,age);
tint=mix(primary,vec3f(1.,0.78,0.49),0.74);
power *= smoothstep(0.,3.,pos.y);
power *= clamp(radius*0.058,0.44,1.0);
`;

// Each bank stays on one side of the firing line. Generate only the
// relevant code. GSL wraps this block in its own modifier function.
export const buildBody = (groundOnly) => /* wgsl */ `
  // Stateless integer scrambling keeps each ember attached to a physical star.
  var age: f32 = timing.x;
  var metres: f32 = ${unit.toFixed(1)};
  var g: f32 = ${earthG} / metres;
  var radius: f32 = origin.w / metres;
  var base: vec3f = origin.xyz / metres;
  var span: f32 = bankWidth / metres;
  var stars: f32 = model.x;
  var drag: f32 = model.y;
  var gravity: f32 = model.z;
  var noiseKey: f32 = timing.w;
  var index: f32 = f32(storageIndex);
  var star: f32 = f32(storageIndex%u32(stars));
  var spiral: f32 = (star+0.5)/stars;
  var lane: f32 = floor(index/stars);
  var samples: f32 = pool/stars;
  // Two splats can carry a single hot fleck. They share its trajectory
  // and clock until it fractures. No extra particles or frame history.
  var grainId: u32 = storageIndex;
  var forkSide: f32 = 0.;
  if (ground==0 && index<pool && lane>1.5 && timing.y>0.65) {
    var sideBit: f32 = lane-2.*floor(0.5*lane);
    var pairBase: f32 = index-sideBit*stars;
    var sameBank: bool = pairBase>=residueInfo.x || pairBase+stars<residueInfo.x;
    if (sameBank && pairBase+stars<pool && fract(pairBase*0.01723+noiseKey*0.135)<0.165) {
      forkSide = sideBit*2.-1.;
      lane -= sideBit;
      grainId = u32(pairBase);
    }
  }
  var rising: bool = ground==0 && index>=pool+3.;
  if (rising) {
    grainId = u32(index-pool-3.) % ${flightSlots}u;
  }
  var v: vec3u = vec3u(u32(star)+u32(noiseKey)*907u,grainId+1u,u32(star)+71u);
  v = (v ^ (v>>vec3u(16u))) * vec3u(0x7feb352du);
  v = (v ^ (v>>vec3u(15u))) * vec3u(0x846ca68bu);
  v = v ^ (v>>vec3u(16u));
  var id: f32 = f32(v.z)*(1.0/4294967296.0);
  var s: vec3f = vec3f(v.xxx & vec3u(1023u,1047552u,1072693248u))/vec3f(1024.,1048576.,1073741824.);
  var u: vec3f = vec3f(v.yyy & vec3u(1023u,1047552u,1072693248u))/vec3f(1024.,1048576.,1073741824.);

  var honey: vec3f = vec3f(1.,0.54,0.13);
  var copper: vec3f = vec3f(1.,0.242,0.028);
  var pos: vec3f = base;
  var tint: vec3f = primary;
  var power: f32 = 0.0;
  var opacityHeadroom: f32 = 0.;
  var size: f32 = 0.04;
  var extentZ: f32 = 1.;
  var intensity: f32 = exposure;

  var liftIndex: f32 = pool+2.-index;
  if (rising) {
    ${groundOnly ? "" : lift}
  } else if (exposure>0.) {
    ${release(groundOnly)}

    // Reserve three slots for the break flash, independent of the grain clock.
    // Skip drag, combustion and shading for unlit or spent grains.
    if (ground==0 && liftIndex<3.) {
      ${groundOnly ? "" : flash}
    } else if (age>=delay && emission>=0. && emission<=visibleLife+flight &&
        (lane<1.5 || filament!=0. || flight>0.)) {
      ${flight(groundOnly)}
      ${burn(groundOnly)}
      ${groundOnly ? groundProjection : aerialProjection}
    }
  }
  // Clip spent grains at the same world height, even when the camera orbits.
  if (pos.y<0.) { power=0.; }
  center=pos*metres-renderOrigin;
  scale=vec3f(size,size,size*extentZ)*metres;
  ${groundOnly ? "" : smokeAttenuation}
  power *= intensity;
  // GSL separates peak alpha from wide opacity in a shader modifier.
  // Map the excess to shapeAmount after occlusion and fading. Bound its
  // effect on the footprint while retaining the full HDR colour at centre.
  shapeAmount = 0.;
  if (power>1. && opacityHeadroom>0.) {
    var excess: f32 = power-1.;
    var wideOpacity: f32 = 1.+opacityHeadroom*excess/(1.+excess);
    shapeAmount = 0.25*(sqrt(1.+2.718281828*log(wideOpacity))-1.);
  }
  color=vec4f(tint*max(1.,power),clamp(power,0.,1.));
`;

// The flower modules use WGSL declarations and arithmetic shared with GLSL ES.
// Only the explicit WebGL2 entry needs the corresponding type spellings.
const glslTypes = {
  bool: "bool",
  f32: "float",
  u32: "uint",
  i32: "int",
  vec2f: "vec2",
  vec3f: "vec3",
  vec3u: "uvec3",
  vec4f: "vec4",
};
export function glslBody(source) {
  return source
    .replaceAll("atan2(", "atan(")
    .replace(/\bvar (\w+): (\w+) =/g, "$2 $1 =")
    .replace(/\b(f32|u32|i32|vec[234]f|vec3u)\b/g, (key) => glslTypes[key]);
}
