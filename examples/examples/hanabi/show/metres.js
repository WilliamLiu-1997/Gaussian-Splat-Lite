import { extraHeight } from "./clearance.js";
import { bloomRadius } from "./spread.js";

// Three.js coordinates are metres, times are seconds. A unit in the existing
// flower recipes spans 5 m. Convert only at the boundary of that local frame.
export const unit = 5;
export const gravity = 9.81;
const maxBloomDiameter = 500;
export const stageAspect = 16 / 9;
export const stageWidth = 100 * stageAspect * unit;
export const launchDepth = 4 * unit;

// Fixed audience position and orbit pivot. Large shells break farther
// behind the same firing line, independent of the viewing angle.
export const view = {
  eye: 12,
  distance: 990,
  pivot: 246,
  halfTan: 59 / 205,
  near: 0.5,
  far: 7500,
  minDistance: 215,
  maxDistance: 5250,
};

// Closed solution for a vertical ascent with constant gravity and linear
// drag. u = drag * flightTime. Impose y(T) = height and vy(T) = 0.
// The WGSL path, side breaks and JS timing all use the same constants.
export const u = 2.6;
export const riseGain = Math.exp(u);
export const riseNorm = riseGain - 1 - u;
export const ascentTime = (height) =>
  Math.sqrt((height * u * u) / (gravity * riseNorm));

// Principal solos, by nominal slot. Heights and radii are in metres.
// Some shells split or have projecting tips, so final spans vary by design.
const solos = new Map([
  [54, [400, 190]],
  [132, [465, 225]],
  [192, [425, 197]],
  [306, [515, 263]],
  [366, [435, 211]],
  [450, [490, 245]],
  [552, [600, 339.25]],
]);
const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
// Leave space for the nominal sphere and a few metres of glow below
// the top of the default view. The firing line stays fixed on orbit.
const elevation =
  Math.atan2(view.pivot - view.eye, view.distance) + Math.atan(view.halfTan);
const hanging = new Set(["kamuro", "willow", "brocade", "shidare", "diadem"]);
const sprayDepths = [-0.19, 0.51, -0.28, 0.2, -0.65, 0.41];

export function placeMetres(e, bank, slot) {
  const low = bank >= 6;
  const seed = (Math.imul(e.key, 0x9e3779b1) >>> 0) / 4294967296;
  const dz = (seed - 0.5) * 6.8;
  e.x *= stageWidth;
  e.launchZ = launchDepth;
  if (e.pattern.ground) {
    // Sprinkle depth into the spray after lift, never into the hardware.
    e.z = launchDepth + unit * sprayDepths[bank - 12];
    e.r *= unit;
    e.launch = 0;
    return;
  }

  // Keep all breaks above the tallest front battery (~186 m). Map
  // the original score into consecutive bands instead of flattening
  // the smaller shells against a shared lower limit.
  const solo = bank === 0 && solos.get(slot);
  if (solo) {
    [e.y, e.r] = solo;
  } else if (bank < 2) {
    // Reserve the upper tier for the wide crowns and final salvos.
    const large = e.r >= 39 || e.y >= 71;
    e.y = large
      ? 400 + (e.y - 67) * 5
      : clamp(310 + 3.8 * (e.y - 50), 310, 380);
    e.r *= large ? 5.18 : 4.78;
  } else if (!low || e.y > 44) {
    e.y = clamp(246 + 2.24 * (e.y - 37), 246, 310);
    e.r = clamp(4.3 * e.r, 48, 126);
  } else {
    e.y = clamp(200 + 2.56 * (e.y - 23.58), 200, 253);
    e.r = clamp(3.72 * e.r, 33.5, 71);
  }

  // Keep depth at the break independent of the common firing line.
  const depth = e.z * unit + dz;
  const remoteLine = e.y >= 400 ? (e.y - 330) * 2.43 : 0;
  e.y += extraHeight(bank, slot);
  // Preserve the carrier and the firing line when tuning a crown.
  // Wider volleys still need clearance for their full spread.
  e.liftRadius = e.r;
  setBloomRadius(e, bloomRadius(e.liftRadius, bank, slot));
  const envelope = Math.max(e.liftRadius, e.r);
  const clearance =
    ((e.y - view.eye) * Math.cos(elevation) + envelope + 4) /
    Math.sin(elevation);
  // The largest shells still open farther behind the front display.
  const setback = Math.max(remoteLine, depth + clearance - view.distance);
  e.z = depth - setback;
  e.launch = ascentTime(e.y);
  if (bank < 2 && e.r >= 180 && hanging.has(e.name)) {
    // Only large charcoal pendants keep spreading for several seconds.
    // Do not change the carrier, general drag law, or short colour shells.
    const weight = clamp((e.r - 180) / 32, 0, 1);
    const t90 = 3.62 + 0.52 * weight;
    e.drag = Math.log(10) / t90;
    e.pendant = true;
    e.pattern = {
      ...e.pattern,
      life: 5.92 + 0.76 * weight,
      trail: Math.max(e.pattern.trail, 3.28 + 0.34 * weight),
    };
  }
}

export function setBloomRadius(e, radius) {
  // Cap the nominal spread before computing drag. The launch and burst
  // centre retain their original trajectory, even for the largest solo.
  e.r = Math.min(radius, maxBloomDiameter / 2);
  // Larger shells take longer to expand. No adjustment to the burn clock.
  const resistance = clamp((150 / e.r) ** 0.17, 0.86, 1.16);
  e.drag = e.pattern.drag * resistance;
}

// Give the opening ascent its full flight from t=0. A rising fan, the
// lower peonies, both wings and then the two high shells open in sequence.
// The original score resumes with its second phrase, including the curtain.
export function overture(e, bank) {
  if (bank >= 12) {
    // The two halves answer one another during the longer opening
    // climb. Keep the first fan at 0.154 s and the last tips alight
    // until the peonies take over, including in the portrait crop.
    e.at -= bank < 15 ? 1.17 : 0.42;
  } else if (bank >= 6) {
    e.at += 2.08;
  } else if (bank === 0) {
    e.at = e.launch;
  } else {
    e.at = [0, 6.17, 4.53, 5.76, 4.74, 6.42][bank];
  }
}
