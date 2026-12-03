import { ProceduralSplats, SplatMesh } from "gaussian-splat-lite";
import * as THREE from "three";
import {
  findRevealStart,
  lampPower,
  makeTracks,
  orbCount,
  orbOpacity,
  randomRange,
} from "./lightPaths.js";
import { endWaveProgress, surfaceStart } from "./revealModifier.js";
import {
  dualPhaseTime,
  effectSeconds,
  meetingPoint,
} from "./revealSettings.js";
import {
  flareWidths,
  segments,
  tailWidths,
  trailModifier,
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

  tracks.forEach((path, track) => {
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

export function createTrails(seed, pathBounds, pathToWorld, layered, layout) {
  const lights = Array.from({ length: orbCount }, () => new THREE.Vector3());
  let tracks = makeTracks(seed, pathBounds, layout);
  let revealStart = layered ? 0 : findRevealStart(tracks);
  const mesh = new SplatMesh({
    splats: trailSource(tracks, seed),
    renderModifiersEnabled: false,
    raycastable: false,
    editable: false,
  });
  mesh.setParameter("inverseScale", 1 / pathToWorld.getMaxScaleOnAxis());
  mesh.setMeshModifiers([trailModifier]);
  mesh.matrixAutoUpdate = false;
  mesh.matrixWorldAutoUpdate = false;
  mesh.matrixWorld.copy(pathToWorld);
  mesh.visible = false;

  function setSeed(value) {
    tracks = makeTracks(value, pathBounds, layout);
    revealStart = layered ? 0 : findRevealStart(tracks);
    const previous = mesh.splats;
    mesh.splats = trailSource(tracks, value);
    previous.dispose();
    return mesh.initialized;
  }
  function revealProgress(time) {
    if (layered) {
      const pass = Math.max(time / dualPhaseTime - 1, 0);
      return pass <= 1
        ? pass * surfaceStart
        : THREE.MathUtils.lerp(surfaceStart, 1, pass - 1);
    }
    return Math.max((time - revealStart) / (effectSeconds - revealStart), 0);
  }
  function endTimeForBounds(worldBounds) {
    const box = worldBounds.clone().applyMatrix4(pathToWorld.clone().invert());
    const far = box.max
      .sub(meetingPoint)
      .max(meetingPoint.clone().sub(box.min));
    const progress = endWaveProgress(
      far.multiply(layout.metric).length(),
      layered,
    );
    const secondsPerUnit = layered
      ? dualPhaseTime / (1 - surfaceStart)
      : effectSeconds - revealStart;
    return effectSeconds + Math.max(0, progress - 1) * secondsPerUnit;
  }
  function update(time) {
    const power = orbOpacity(time);
    const head = time / effectSeconds;
    tracks.forEach((path, i) => {
      path.getPointAt(head, lights[i]);
    });
    mesh.setParameter("flight", head);
    mesh.setParameter("power", power);
    mesh.setParameter("pulse", time * 4);
    return lampPower(time, power);
  }
  return {
    lights,
    setSeed,
    update,
    revealProgress,
    endTimeForBounds,
    mesh,
    dispose: () => mesh.dispose(),
  };
}
