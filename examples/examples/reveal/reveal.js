import { SplatMesh } from "gaussian-splat-lite";
import * as THREE from "three";
import { bindBackendSelect } from "../../shared/backendSelect.js";
import { replaceRenderer } from "../../shared/exampleRenderer.js";
import { mountExampleShell } from "../../shared/exampleShell.js";
import { flySpeedForBounds } from "../../shared/frameBounds.js";
import { bindPerformanceMode } from "../../shared/performanceMode.js";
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
let playing = true;
let previousTime;
let disposed = false;
let switching = false;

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
  timeline.max = reveal.duration;
  timeline.value = elapsed;
  clock.textContent = `${elapsed.toFixed(1)} / ${reveal.duration} s`;
  const action = playing ? "Pause" : reveal.progress === 1 ? "Replay" : "Play";
  if (play.title !== action) {
    play.title = action;
    play.setAttribute("aria-label", action);
    playIcon.setAttribute("d", playbackIcons[action]);
  }
}

async function createReveal() {
  const current = new SplatReveal(model, {
    mode: mode.value,
    ...preset.reveal,
  });
  reveal = current;
  try {
    await current.initialized;
  } catch (error) {
    if (disposed || current !== reveal) return;
    throw error;
  }
  if (disposed || current !== reveal) return;
  previousTime = performance.now();
  syncPlayback();
  requestRender();
}

function drawFrame(time = performance.now()) {
  if (switching || document.hidden || !reveal?.isInitialized) return;
  if (!active.canDraw(drawFrame, playing)) {
    stats.update(time, false);
    return;
  }
  const delta = Math.max(0, time - previousTime) / 1000;
  previousTime = time;
  reveal.update(playing ? delta : 0);
  if (playing) {
    playing = reveal.progress < 1;
    if (!playing) requestRender();
    syncPlayback();
  }
  active.draw();
  stats.update(time, true);
}

function render(time) {
  active.controls.update(time);
  drawFrame(time);
}

async function setBackend(value) {
  const wasDisabled = mode.disabled;
  setPlaybackDisabled(true);
  switching = true;
  try {
    const next = await replaceRenderer(active, value, {
      scene,
      camera,
      viewport,
      toolbar,
      onDirty: requestRender,
      isDisposed: () => disposed,
      async prepare(next) {
        next.renderer.setClearColor(0x000000, 1);
        next.splats.minPixelRadius = 0.7;
        // The first renderer starts its loop once the reveal exists.
        if (!reveal) return;
        await reveal.initialized;
        await next.splats.update({ scene, camera });
        if (!disposed) await next.renderer.setAnimationLoop(render);
      },
      activate(next) {
        next.setPerformanceMode(performanceMode.checked);
        active = next;
        shell.bindCameraMode(next.controls);
      },
    });
    return next?.backend;
  } finally {
    switching = false;
    previousTime = performance.now();
    if (!disposed) setPlaybackDisabled(wasDisabled);
  }
}

function restartMode() {
  reveal.dispose();
  playing = true;
  void createReveal().catch(shell.showError);
}
mode.addEventListener("change", restartMode);
play.addEventListener("click", () => {
  if (reveal.progress === 1) reveal.progress = 0;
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
window.addEventListener("resize", () => active?.resize(viewport));
window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  disposed = true;
  stats.dispose();
  reveal?.dispose();
  active?.dispose();
  model?.dispose();
});

async function start() {
  shell.showLoading(file);
  await selectBackend("webgpu");
  if (disposed) return;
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
  active.renderer.setAnimationLoop(render);
}

start().catch(shell.showError);
