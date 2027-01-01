import { ProceduralSplats, SplatMesh } from "gaussian-splat-lite";
import { AdditiveBlending, Vector2 } from "three";
import { cueAt, score } from "../show/score.js";
import { allocateBanks } from "./afterglow.js";
import { createLaunchers } from "./launchers.js";
import { createLens as createNodeLens } from "./lens/gpu-lens.js";
import { createLens as createWebGLLens } from "./lens/lens.js";
import { animate, makeModifier } from "./stars.js";

export function createStage({ renderer, splats }, scene, camera) {
  renderer.setClearColor(0x000000, 0);
  splats.encodeLinear = false;
  splats.minPixelRadius = 0;
  splats.minAlpha = 0.0019;
  splats.minSortIntervalMs = 350;
  splats.maxStdDev = 2.74;
  splats.material.blending = AdditiveBlending;

  const lens = renderer.isWebGPURenderer
    ? createNodeLens(renderer)
    : createWebGLLens(renderer);
  const size = new Vector2();
  const launchers = createLaunchers(scene);
  const aerial = makeModifier(false);
  const ground = makeModifier(true);
  let meshes = [];
  let disposed = false;
  let time = 0;

  function resize() {
    renderer.getDrawingBufferSize(size);
    // Keep fine trails on landscape phones, but cap the seven HDR targets.
    const density = Math.max(2, 980 / renderer.domElement.clientHeight);
    const scale = Math.min(
      1,
      density / renderer.getPixelRatio(),
      Math.sqrt(2900000 / (size.x * size.y)),
    );
    const height = Math.round(size.y * scale);
    lens.resize(Math.round(size.x * scale), height);
    splats.preBlurAmount = Math.max(0.16, 0.205 * (1080 / height) ** 2);
  }

  function clearBanks() {
    for (const mesh of meshes) {
      mesh.removeFromParent();
      mesh.dispose();
    }
    meshes = [];
  }

  async function setCount(count) {
    clearBanks();
    // Share seed buffers between banks of the same size. Each mesh keeps its own uniforms.
    const buffers = new Map();
    meshes = allocateBanks(score, count / 100000).map((part) => {
      const { count: n, lane } = part;
      if (!buffers.has(n))
        buffers.set(
          n,
          new ProceduralSplats({ centers: new Float32Array(n * 3) }),
        );
      const mesh = new SplatMesh({
        splats: buffers.get(n),
        editable: false,
        raycastable: false,
      });
      mesh.userData.part = part;
      mesh.setShaderModifiers([
        lane.events[0].pattern.ground ? ground : aerial,
      ]);
      return mesh;
    });
    await Promise.all(meshes.map((mesh) => mesh.initialized));
    if (!disposed) scene.add(...meshes);
  }

  function update(seconds, firstLap) {
    time = seconds;
    camera.updateMatrixWorld();
    lens.smoke.update(camera, time, firstLap);
    launchers.update(time, firstLap, lens.smoke, camera);
    // The main bank and its adjacent ember bank share one timeline lookup.
    let previous, cue;
    for (const mesh of meshes) {
      const { lane } = mesh.userData.part;
      if (lane !== previous) cue = cueAt(lane, time);
      animate(mesh, lane, time, firstLap, lens.smoke, cue);
      previous = lane;
    }
  }

  return {
    resize,
    setCount,
    update,
    async prepare(count) {
      await Promise.all([
        setCount(count),
        splats.prepareShaderModifiers([aerial]),
        splats.prepareShaderModifiers([ground]),
      ]);
    },
    render() {
      lens.draw(scene, camera, time);
    },
    dispose() {
      disposed = true;
      clearBanks();
      lens.dispose();
      launchers.dispose();
    },
  };
}
