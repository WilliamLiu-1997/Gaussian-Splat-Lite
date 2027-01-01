import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Float32BufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
} from "three";
import { duration } from "../show/score.js";
import { mouth, sites } from "./launch-sites.js";
import { rackGeometry } from "./rack-geometry.js";

// A small, feathered patch of reflected light on the ground under each
// support. Fade to the same night black without adding a horizon line.
function groundSpill() {
  const pos = [],
    colors = [],
    index = [];
  for (const [radius, light] of [
    [0, 0.01],
    [0.27, 0.045],
    [0.53, 0.022],
    [1, 0],
  ]) {
    for (let j = 0; j < 12; j++) {
      const a = (j * Math.PI) / 6,
        r = radius * (1 + 0.075 * Math.sin(j * 13));
      pos.push(r * Math.cos(a), -0.008, r * Math.sin(a));
      colors.push(light, light * 0.86, light * 0.74);
    }
  }
  for (let row = 0; row < 3; row++)
    for (let j = 0; j < 12; j++) {
      const a = row * 12 + j,
        b = row * 12 + ((j + 1) % 12);
      index.push(a, b, a + 12, a + 12, b, b + 12);
    }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geo.setIndex(index);
  return geo;
}

export function createLaunchers(scene) {
  const surface = new MeshBasicMaterial({ vertexColors: true });
  const wash = new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const spill = new InstancedMesh(groundSpill(), wash, sites.length);
  const matrix = new Matrix4(),
    tint = new Color();
  const tubes = new InstancedMesh(
    rackGeometry("barrel"),
    surface,
    11 * sites.length,
  );
  const frames = new InstancedMesh(rackGeometry("fan"), surface, sites.length);
  tubes.name = "Launch · fan tubes";
  frames.name = "Launch · fan";
  spill.name = "Launch · ground spill";
  const lod = [
    { mesh: tubes, near: tubes.geometry, far: rackGeometry("barrel", true) },
    { mesh: frames, near: frames.geometry, far: rackGeometry("fan", true) },
  ];
  for (const [i, p] of sites.entries()) {
    frames.setMatrixAt(i, matrix.makeTranslation(p.x, 0, p.z));
    spill.setMatrixAt(
      i,
      matrix.makeScale(6.6, 1, 3.5).setPosition(p.x, 0, p.z),
    );
    for (const { x, column } of p.sockets) {
      const lean = 0.117 * column;
      matrix.makeTranslation(x - lean, 0, p.z);
      matrix.elements[4] = lean / mouth;
      tubes.setMatrixAt(11 * i + column + 5, matrix);
    }
  }
  const meshes = [frames, tubes, spill];
  scene.add(...meshes);
  for (const mesh of meshes) {
    mesh.setColorAt(0, tint);
    mesh.instanceColor.setUsage(DynamicDrawUsage);
  }
  const heat = new Float32Array(11);
  function update(time, firstLap, smoke, camera) {
    time %= duration;
    const eye = camera.position;
    let nearest = Infinity;
    const { lights, lightCount } = smoke;
    for (const [i, p] of sites.entries()) {
      heat.fill(0);
      nearest = Math.min(
        nearest,
        (p.x - eye.x) ** 2 + (p.z - eye.z) ** 2 + eye.y ** 2,
      );
      let r = 0.025,
        g = 0.032,
        b = 0.049;
      for (let j = 0; j < lightCount; j++) {
        const l = lights[j];
        const d2 = (p.x - l.x) ** 2 + (p.z - l.z) ** 2 + l.y * l.y;
        const fill = (0.148 * l.range) / (l.range + d2);
        r += fill * l.red;
        g += fill * l.green;
        b += fill * l.blue;
      }
      // The ignition is brief and warm. Reconstruct each pulse directly
      // from the show clock so a seek or a paused orbit never relights it.
      let hot = 0;
      for (const pulse of p.pulses) {
        let age = time - pulse.at;
        if (age < 0 && !firstLap) age += duration;
        if (age < 0 || age > pulse.span + 0.68) continue;
        const burn = Math.max(0, age - pulse.span);
        const flicker =
          0.72 + 0.18 * Math.sin(39 * age + p.x) + 0.1 * Math.sin(78 * age);
        const flash =
          pulse.strength *
          (0.42 * Math.exp(-age * 14) + 0.38 * flicker * Math.exp(-burn * 8.7));
        hot += flash;
        // The active lip lights its immediate neighbours.
        for (let n = 0; n < 11; n++)
          heat[n] += flash / (1 + 1.14 * (n - 5 - pulse.column) ** 2);
      }
      for (let n = 0; n < 11; n++) {
        const flare = 0.052 * hot + 1.36 * heat[n];
        tint.setRGB(r + flare, g + flare * 0.47, b + flare * 0.18);
        tubes.setColorAt(i * 11 + n, tint);
      }
      hot = 0.96 * (1 - Math.exp((-hot * 0.46) / 0.96));
      tint.setRGB(r + hot, g + hot * 0.43, b + hot * 0.13);
      frames.setColorAt(i, tint);
      spill.setColorAt(i, tint);
    }
    for (const item of lod)
      item.mesh.geometry = nearest < 240 ** 2 ? item.near : item.far;
    for (const mesh of meshes) mesh.instanceColor.needsUpdate = true;
  }
  return {
    update,
    dispose() {
      scene.remove(...meshes);
      for (const mesh of meshes) mesh.dispose();
      for (const { near, far } of lod) {
        near.dispose();
        far.dispose();
      }
      spill.geometry.dispose();
      surface.dispose();
      wash.dispose();
    },
  };
}
