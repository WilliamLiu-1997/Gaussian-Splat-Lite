import * as THREE from "three";
import {
  effectSeconds,
  lightFalloff,
  meetingPoint,
  meetingTime,
  referenceRadius,
} from "./revealSettings.js";

const peakLightPower = 0.75;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const smooth = THREE.MathUtils.smoothstep;
export const orbCount = 3;
const sectorCount = 36;
const fullTurn = 2 * Math.PI;

export function sampleBoundary(meshes, worldToPath, layout) {
  const { metric, floor, orbitCenter } = layout;
  const sectors = Array.from({ length: sectorCount }, () => new Map());
  const total = meshes.reduce(
    (sum, m) => sum + (m.splats?.getNumSplats() ?? 0),
    0,
  );
  const stride = Math.max(1, Math.ceil(total / 16384));
  const matrix = new THREE.Matrix4();
  const offset = new THREE.Vector3();
  for (const mesh of meshes) {
    matrix.multiplyMatrices(worldToPath, mesh.matrixWorld);
    mesh.forEachSplat((_i, center, _scale, _q, opacity) => {
      if (opacity < 0.08) return;
      const p = center.clone().applyMatrix4(matrix);
      if (
        offset.subVectors(p, meetingPoint).multiply(metric).lengthSq() >
        referenceRadius ** 2
      )
        return;
      if (p.y < floor.top) {
        if (
          p.y < floor.bottom ||
          Math.max(Math.abs(p.x), Math.abs(p.z)) < floor.footprint
        )
          return;
        p.y = floor.pathHeight;
      }
      const dx = p.x - orbitCenter.x;
      const dz = p.z - orbitCenter.z;
      const angle = THREE.MathUtils.euclideanModulo(
        Math.atan2(dz, dx),
        fullTurn,
      );
      const sector =
        sectors[Math.floor((angle / fullTurn) * sectorCount) % sectorCount];
      const band = Math.floor(p.y / 0.4);
      const d2 = dx * dx + dz * dz;
      if (!sector.has(band) || d2 > sector.get(band).d2)
        sector.set(band, { p, d2 });
    }, stride);
  }
  const boundary = sectors
    .filter((s) => s.size)
    .map((s) => [...s].sort(([a], [b]) => a - b).map(([, point]) => point.p));
  if (boundary.length >= orbCount) return boundary;
  // Degenerate or not-yet-resident geometry can still fly around the requested range.
  return sectors.map((_, i) => {
    const angle = (fullTurn * i) / sectorCount;
    return [
      meetingPoint
        .clone()
        .add(
          V(Math.cos(angle), 0, Math.sin(angle)).multiplyScalar(
            referenceRadius,
          ),
        ),
    ];
  });
}

export function randomRange(initialSeed) {
  let seed = initialSeed;
  return (min, max) => {
    seed = (seed + 0x9e3779b9) >>> 0;
    let n = Math.imul(seed ^ (seed >>> 16), 0x21f0aaad);
    n = Math.imul(n ^ (n >>> 15), 0x735a2d97);
    return min + (max - min) * (((n ^ (n >>> 15)) >>> 0) / 0x100000000);
  };
}

export function makeTracks(seed, boundary, layered, layout) {
  const { orbitCenter, minPathHeight } = layout;
  const { min, max } = layout.guide;
  const range = randomRange(seed);
  function endpoints(offset) {
    const spacing = boundary.length / orbCount;
    return Array.from({ length: orbCount }, (_, i) => {
      const sector =
        Math.floor(offset + spacing * i + range(0, spacing * 0.55)) %
        boundary.length;
      const points = boundary[sector];
      return points[Math.floor(range(0, points.length))].clone();
    });
  }
  const startPhase = range(0, boundary.length);
  const starts = endpoints(startPhase);
  const ends = endpoints(startPhase + boundary.length * range(0.3, 0.7));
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
    const middle = layered ? guide : meetingPoint;
    const path = new THREE.CatmullRomCurve3([
      start,
      bend(start),
      middle,
      bend(end),
      end,
    ]);
    // The middle knot is at parameter .5, but its arc-length fraction depends on the seed.
    const lengths = path.getLengths();
    return { path, split: lengths[(lengths.length - 1) / 2] / lengths.at(-1) };
  });
}
export function flightProgress(split, phase) {
  // Blend the two arc-length speeds at the meeting point.
  const span = phase < 0 ? split : 1 - split;
  const joinSpeed = 2 * split * (1 - split);
  return THREE.MathUtils.clamp(
    split +
      phase * THREE.MathUtils.lerp(span, joinSpeed, (1 - Math.abs(phase)) ** 2),
    0,
    1,
  );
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
  // Use the same strongest-light falloff as the splat shader, on the final approach.
  let brighter = lampPower(meetingTime, orbOpacity(meetingTime));
  for (let i = 1; i <= 64; i++) {
    const phase = -i / 64;
    const time = meetingTime * (1 + phase);
    const nearestSq = Math.min(
      ...tracks.map(({ path, split }) =>
        path
          .getPointAt(flightProgress(split, phase), point)
          .distanceToSquared(meetingPoint),
      ),
    );
    const light =
      lampPower(time, orbOpacity(time)) * Math.exp(-lightFalloff * nearestSq);
    if (light < threshold) {
      const fraction = (brighter - threshold) / (brighter - light);
      return meetingTime * (1 - (i - 1 + fraction) / 64);
    }
    brighter = light;
  }
  return 0;
}
