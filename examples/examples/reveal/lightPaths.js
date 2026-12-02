import * as THREE from "three";
import {
  effectSeconds,
  lightFalloff,
  meetingPoint,
  meetingTime,
} from "./revealSettings.js";

const peakLightPower = 0.75;
const endpointScale = 0.95;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const smooth = THREE.MathUtils.smoothstep;
export const orbCount = 3;

export function randomRange(initialSeed) {
  let seed = initialSeed;
  return (min, max) => {
    seed = (seed + 0x9e3779b9) >>> 0;
    let n = Math.imul(seed ^ (seed >>> 16), 0x21f0aaad);
    n = Math.imul(n ^ (n >>> 15), 0x735a2d97);
    return min + (max - min) * (((n ^ (n >>> 15)) >>> 0) / 0x100000000);
  };
}

export function makeTracks(seed, bounds, layout) {
  const { orbitCenter, minPathHeight } = layout;
  const { min, max } = layout.guide;
  const range = randomRange(seed);
  const center = bounds.getCenter(new THREE.Vector3());
  const corners = [
    V(bounds.min.x, 0, bounds.min.z),
    V(bounds.max.x, 0, bounds.min.z),
    V(bounds.max.x, 0, bounds.max.z),
    V(bounds.min.x, 0, bounds.max.z),
  ];
  function endpoints(offset) {
    return Array.from({ length: orbCount }, (_, i) => {
      const position = (offset + ((i + range(0, 0.55)) * 4) / orbCount) % 4;
      const side = Math.floor(position);
      const point = corners[side]
        .clone()
        .lerp(corners[(side + 1) % 4], position - side);
      point.y = range(bounds.min.y, bounds.max.y);
      return point.lerp(center, 1 - endpointScale);
    });
  }
  const startPhase = range(0, 4);
  const starts = endpoints(startPhase);
  const ends = endpoints(startPhase + range(1.2, 2.8));
  return starts.map((start, i) => {
    const end = ends[i];
    const guide = V(
      range(min.x, max.x),
      range(min.y, max.y),
      range(min.z, max.z),
    );
    function bend(edge) {
      const tangent = V(
        orbitCenter.z - edge.z,
        0,
        edge.x - orbitCenter.x,
      ).normalize();
      const p = edge
        .clone()
        .lerp(guide, range(0.35, 0.58))
        .addScaledVector(tangent, range(-1.45, 1.45));
      p.y = Math.max(minPathHeight, p.y + range(-0.5, 0.75));
      return p;
    }
    return new THREE.CatmullRomCurve3([
      start,
      bend(start),
      guide,
      bend(end),
      end,
    ]);
  });
}

export function orbOpacity(time) {
  return (
    smooth(time, 0, 1.2) *
    (1 - smooth(time, effectSeconds - 0.72, effectSeconds))
  );
}

export function lampPower(time, opacity) {
  return peakLightPower * opacity * smooth(time, 0.85, 3.25);
}

export function findRevealStart(tracks) {
  const threshold = 0.6;
  const point = new THREE.Vector3();
  let previousLight = 0;
  for (let i = 1; i <= 64; i++) {
    const time = (i / 64) * meetingTime;
    const nearestSq = Math.min(
      ...tracks.map((path) =>
        path
          .getPointAt(time / effectSeconds, point)
          .distanceToSquared(meetingPoint),
      ),
    );
    const light =
      lampPower(time, orbOpacity(time)) * Math.exp(-lightFalloff * nearestSq);
    if (light >= threshold) {
      const fraction = (threshold - previousLight) / (light - previousLight);
      return ((i - 1 + fraction) / 64) * meetingTime;
    }
    previousLight = light;
  }
  return meetingTime;
}
