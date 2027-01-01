import { riseGain, riseNorm, u } from "../show/metres.js";
import { mounts } from "./launch-sites.js";

const competition = new Set([
  "chrysanthemum",
  "competition",
  "yaeshin",
  "henka",
]);

// A closed flight with horizontal drag. Eliminate the initial velocity
// using the known endpoint, leaving the crosswind term T * (t/T - along).
// Keep this phase identical for the GSL heads, shedding, smoke and audio.
export function liftSignature(e) {
  const bits = Math.imul(e.key ^ 0x65d1, 0x9e3779b1) >>> 0;
  const pick = (bits & 1023) / 1024,
    variety = ((bits >>> 10) & 1023) / 1024;
  const phase = (bits >>> 20) * ((2 * Math.PI) / 4096);
  const local = 0.18 + 1.82 * variety * variety;
  const cross =
    e.launch * (0.22 + 0.53 * Math.sin(e.at * 0.057) + local * Math.cos(phase));
  const depth = e.launch * (-0.29 + local * Math.sin(phase));
  let light = 0,
    cutoff = 0.16;
  // The launch charge lights the rack separately. Ordinary unadorned
  // shells are mostly invisible after leaving it.
  if (e.pattern.silverTrace) {
    light = 0.54;
    cutoff = 0.976;
  } else if (e.name === "nobori") {
    light = 0.33 + 0.08 * variety;
    cutoff = 0.89;
  } else if (e.opening) {
    light = 0.49;
    cutoff = 0.91;
  } else if (Math.abs(e.z - e.launchZ) < 0.42 * e.y) {
    // Ascending ornaments suit selected large shells. Leave distant
    // breaks dark, especially when seen from the side of the firing line.
    const featured = competition.has(e.name) && e.liftRadius > 84;
    if (featured && pick > 0.24) {
      light = 0.33 + 0.13 * variety;
      cutoff = 0.81 + 0.14 * pick;
    } else if (!featured && e.liftRadius > 86 && pick > 0.895) {
      light = 0.19 + 0.09 * variety;
      cutoff = 0.59 + 0.22 * variety;
    } else if (pick > 0.71) {
      light = 0.026 + 0.052 * variety;
      cutoff = 0.105 + 0.16 * variety;
    }
  }
  return [light, cutoff, cross, depth];
}

export function flightPoint(e, phase, signature = liftSignature(e)) {
  const a = riseGain * (1 - Math.exp(-u * phase));
  const along = a / (riseGain - 1);
  const height = (a - u * phase) / riseNorm;
  const socket = mounts.get(e);
  return {
    x: socket.x + (e.x - socket.x) * along + signature[2] * (phase - along),
    y: socket.y + (e.y - socket.y) * height,
    z: socket.z + (e.z - socket.z) * along + signature[3] * (phase - along),
  };
}
