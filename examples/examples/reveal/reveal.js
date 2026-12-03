import { SplatMesh } from "gaussian-splat-lite";
import * as THREE from "three";
import { createRenderer } from "../../shared/exampleRenderer.js";
import { flySpeedForBounds } from "../../shared/frameBounds.js";
import { requestedBackend } from "../../shared/rendererBackend.js";
import { replaceRenderer } from "../../shared/replaceRenderer.js";
import { bindBackendSelect } from "../shared/backendSelect.js";
import { mountExampleShell } from "../shared/exampleShell.js";
import { bindPerformanceMode } from "../shared/performanceMode.js";
import { SplatReveal } from "./SplatReveal.js";
import { junkShopReveal as preset } from "./junkShopReveal.js";

const file = preset.model;
const shell = mountExampleShell({
  title: "Reveal",
  viewportLabel: "Junk Shop reveal animation",
  info: "Stardust and Bloom reveal animations for the same scene.",
});
const { viewport, toolbar, stats } = shell;
const selectBackend = bindBackendSelect(setBackend);
const performanceMode = bindPerformanceMode((enabled) =>
  active.setPerformanceMode(enabled),
);
const mode = document.querySelector("#mode");
const play = document.querySelector("#play");
const playIcon = play.querySelector("path");
const playbackIcons = {
  Play: "m7 4 13 8-13 8z",
  Pause: "M5 4h5v16H5z M14 4h5v16h-5z",
  Replay: "M12 5V1L7 6l5 5V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z",
};
const timeline = document.querySelector("#timeline");
const clock = document.querySelector("#clock");

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, 1, 0.08, 120);
let active;
let model;
let reveal;
let playbackDuration;
let playing = true;
let previousTime;
let disposed = false;

function requestRender() {
  active?.requestFrame();
}

function setPlaybackDisabled(disabled) {
  mode.disabled = play.disabled = timeline.disabled = disabled;
}

function resetView() {
  camera.position.copy(preset.view.position);
  camera.lookAt(preset.view.target);
  camera.updateMatrixWorld(true);
  active.controls.setCamera(camera);
  requestRender();
}

function syncPlayback() {
  const elapsed = reveal.progress * reveal.duration;
  timeline.max = playbackDuration;
  timeline.value = elapsed;
  clock.textContent = `${elapsed.toFixed(1)} / ${playbackDuration.toFixed(1)} s`;
  const action = playing
    ? "Pause"
    : reveal.progress >= playbackDuration / reveal.duration
      ? "Replay"
      : "Play";
  if (play.title !== action) {
    play.title = action;
    play.setAttribute("aria-label", action);
    playIcon.setAttribute("d", playbackIcons[action]);
  }
}

function applyRevealParameters() {
  for (const name in reveal.parameters)
    model.setParameter(name, reveal.parameters[name]);
}

function clearReveal() {
  if (!reveal) return;
  model.setShaderModifiers([]);
  for (const name in reveal.parameters) model.deleteParameter(name);
  reveal.dispose();
  reveal = null;
}

async function createReveal() {
  const current = new SplatReveal({
    mode: mode.value,
    ...preset.reveal,
  });
  reveal = current;
  current.trails.layers = model.layers;
  model.add(current.trails);
  applyRevealParameters();
  model.setShaderModifiers(current.modifiers);
  try {
    await current.initialized;
  } catch (error) {
    if (disposed || current !== reveal) return;
    clearReveal();
    throw error;
  }
  if (disposed || current !== reveal) return;
  model.updateWorldMatrix(true, false);
  const bounds = model.getBoundingBox(true).applyMatrix4(model.matrixWorld);
  playbackDuration =
    Math.ceil(current.getDurationForBounds(bounds) * 100) / 100;
  previousTime = performance.now();
  syncPlayback();
  requestRender();
}

function drawFrame(time = performance.now()) {
  if (document.hidden || !reveal?.isInitialized) return;
  if (!active.canDraw(drawFrame, playing)) {
    stats.update(time, false);
    return;
  }
  const delta = Math.max(0, time - previousTime) / 1000;
  previousTime = time;
  if (
    playing &&
    reveal.progress * reveal.duration + delta >= playbackDuration
  ) {
    reveal.progress = playbackDuration / reveal.duration;
    playing = false;
    requestRender();
  }
  if (reveal.update(playing ? delta : 0)) {
    applyRevealParameters();
    syncPlayback();
  }
  active.draw();
  stats.update(time, true);
}

function render(time) {
  active.controls.update(time);
  drawFrame(time);
}

function clearModel() {
  clearReveal();
  setPlaybackDisabled(true);
  model?.removeFromParent();
  model?.dispose();
  model = null;
}

async function setBackend(backend) {
  const next = await createRenderer(backend, scene, camera, requestRender);
  await replaceRenderer(active, next, {
    toolbar,
    clearModel,
    isDisposed: () => disposed,
    activate(state) {
      active = state;
      state.mount(viewport);
      state.setPerformanceMode(performanceMode.checked);
      shell.bindCameraMode(state.controls);
      state.renderer.setClearColor(0x000000, 1);
      state.splats.minPixelRadius = 0.7;
    },
  });
  if (disposed) return;
  shell.showLoading(file);
  active.renderer.setAnimationLoop(render);
  await loadModel().catch(shell.showError);
  return active.backend;
}

function restartMode() {
  clearReveal();
  playing = true;
  void createReveal().catch(shell.showError);
}
mode.addEventListener("change", restartMode);
play.addEventListener("click", () => {
  if (reveal.progress >= playbackDuration / reveal.duration)
    reveal.progress = 0;
  playing = !playing;
  previousTime = performance.now();
  syncPlayback();
  requestRender();
});
timeline.addEventListener("input", () => {
  playing = false;
  reveal.progress = timeline.valueAsNumber / reveal.duration;
  syncPlayback();
  requestRender();
});
shell.controlsReset.addEventListener("click", () => {
  mode.selectedIndex = 0;
  restartMode();
  void selectBackend("webgpu");
});
shell.resetViewButton.addEventListener("click", resetView);
document.addEventListener("visibilitychange", () => {
  previousTime = performance.now();
});
window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  disposed = true;
  stats.dispose();
  clearModel();
  active?.dispose();
});

async function loadModel() {
  playing = true;
  model = new SplatMesh({
    url: file.url,
    fileName: file.name,
    fileType: file.fileType,
    blindData: false,
    onProgress: shell.loadProgress(file),
  });
  await model.initialized;
  if (disposed) return;
  active.controls.flySpeedMultiplier = flySpeedForBounds(
    model.getBoundingBox(),
  );
  model.rotation.x = file.rotationX;
  scene.add(model);
  resetView();
  shell.setLoadingDetail("Preparing reveal…");
  await createReveal();
  if (disposed) return;
  await active.splats.update({ scene, camera });
  if (disposed) return;
  setPlaybackDisabled(false);
  shell.showReady(file, model.numSplats);
  previousTime = performance.now();
}

selectBackend(requestedBackend({ useExamplePreference: true })).catch(
  shell.showError,
);
