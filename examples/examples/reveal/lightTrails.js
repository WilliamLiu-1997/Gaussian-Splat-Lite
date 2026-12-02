import { ProceduralSplats, SplatMesh } from "gaussian-splat-lite";
import * as THREE from "three";
import {
  findRevealStart,
  flightProgress,
  lampPower,
  makeTracks,
  orbCount,
  orbOpacity,
  randomRange,
  sampleBoundary,
} from "./lightPaths.js";
import { surfaceStart } from "./revealModifier.js";
import { dualPhaseTime, effectSeconds, meetingTime } from "./revealSettings.js";
import {
  createTrailModifier,
  flareWidths,
  segments,
  tailWidths,
} from "./trailModifier.js";

const fullTurn = 2 * Math.PI;
const speckCount = 180;
const maxSpeckLife = 0.17;

// Birth and lifetime use arc-length fractions, so scrubbing samples the same particles in either direction.
function emitSpecks(curve, range) {
  return Array.from({ length: speckCount }, (_, i) => {
    const birth = (i + range(0, 1)) / speckCount;
    const origin = curve.getPointAt(birth);
    const tangent = curve.getTangentAt(birth);
    const side = new THREE.Vector3()
      .crossVectors(
        tangent,
        Math.abs(tangent.y) < 0.9
          ? new THREE.Vector3(0, 1, 0)
          : new THREE.Vector3(1, 0, 0),
      )
      .normalize();
    const drift = side
      .applyAxisAngle(tangent, range(0, fullTurn))
      .multiplyScalar(range(0.12, 0.5));
    return {
      birth,
      origin,
      drift,
      life: range(0.068, maxSpeckLife),
      size: range(0.05, 0.13),
      brightness: range(0.5, 1.7),
    };
  });
}

const longAxis = new THREE.Vector3(1, 0, 0);

// Keep each head and ribbon segment near its source center for WebGL depth sorting.
function trailSource(tracks, seed) {
  const count = tracks.length * (segments * 2 + speckCount) * 3;
  const centers = new Float32Array(count * 3);
  const scales = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const quaternions = new Float32Array(count * 4);
  const opacities = new Float32Array(count);
  const range = randomRange(seed ^ 0x6d2b79f5);
  const center = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  let index = 0;

  function layers(
    track,
    position,
    length,
    radii,
    size,
    brightness,
    phase,
    life,
  ) {
    for (const [layer, radius] of radii.entries()) {
      position.toArray(centers, index * 3);
      rotation.toArray(quaternions, index * 4);
      scales.set([length, size * radius, brightness], index * 3);
      colors.set([track * 3 + layer, phase, life], index * 3);
      opacities[index++] = life !== 0 && layer === 0 ? 3.584 : 1;
    }
  }

  tracks.forEach(({ path }, track) => {
    const points = path.getSpacedPoints(segments);
    for (let i = 0; i < segments; i++) {
      tangent.subVectors(points[i + 1], points[i]);
      const length = tangent.length();
      center.copy(points[i]).addScaledVector(tangent, 0.5);
      rotation.setFromUnitVectors(longAxis, tangent.normalize());
      layers(track, center, length, tailWidths, 0.14, 1, i, 0);
      layers(track, center, length, flareWidths, 0.42, 1, i, -1);
    }
    for (const speck of emitSpecks(path, range)) {
      const length = speck.drift.length();
      rotation.setFromUnitVectors(
        longAxis,
        tangent.copy(speck.drift).normalize(),
      );
      layers(
        track,
        speck.origin,
        length,
        flareWidths,
        speck.size * 0.5,
        speck.brightness,
        speck.birth,
        speck.life,
      );
    }
  });
  return new ProceduralSplats({
    centers,
    scales,
    colors,
    quaternions,
    opacities,
  });
}

export function createTrails(
  group,
  seed,
  meshes,
  pathToWorld,
  layered,
  layout,
) {
  const boundary = sampleBoundary(meshes, pathToWorld.clone().invert(), layout);
  const lights = Array.from({ length: orbCount }, () => new THREE.Vector3());
  const flight = new THREE.Vector3();
  let tracks = makeTracks(seed, boundary, layered, layout);
  let revealStart = layered ? 0 : findRevealStart(tracks);
  const mesh = new SplatMesh({
    splats: trailSource(tracks, seed),
    renderModifiersEnabled: false,
    raycastable: false,
    editable: false,
  });
  const modifier = createTrailModifier(1 / pathToWorld.getMaxScaleOnAxis());
  mesh.addMeshModifier(modifier);
  group.add(mesh);

  function setSeed(value) {
    tracks = makeTracks(value, boundary, layered, layout);
    revealStart = layered ? 0 : findRevealStart(tracks);
    const previous = mesh.splats;
    mesh.splats = trailSource(tracks, value);
    previous.dispose();
    return mesh.initialized;
  }
  function revealProgress(time) {
    if (layered) {
      const pass = THREE.MathUtils.clamp(time / dualPhaseTime - 1, 0, 2);
      return pass <= 1
        ? pass * surfaceStart
        : THREE.MathUtils.lerp(surfaceStart, 1, pass - 1);
    }
    return THREE.MathUtils.clamp(
      (time - revealStart) / (effectSeconds - revealStart),
      0,
      1,
    );
  }
  function update(time) {
    const power = orbOpacity(time);
    const phase = THREE.MathUtils.clamp(
      (time - meetingTime) / meetingTime,
      -1,
      1,
    );
    tracks.forEach(({ path, split }, i) => {
      const head = layered
        ? time / effectSeconds
        : flightProgress(split, phase);
      flight.setComponent(i, head);
      path.getPointAt(head, lights[i]);
    });
    modifier.setUniform("flight", flight);
    modifier.setUniform("power", power);
    modifier.setUniform("pulse", time * 4);
    return lampPower(time, power);
  }
  return {
    lights,
    setSeed,
    update,
    revealProgress,
    mesh,
    dispose: () => mesh.dispose(),
  };
}
