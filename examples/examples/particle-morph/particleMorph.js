import { SplatMesh } from "gaussian-splat-lite";
import { MathUtils, PerspectiveCamera, Scene, Vector3 } from "three";
import { createRenderer } from "../../shared/exampleRenderer.js";
import { frameBounds } from "../../shared/frameBounds.js";
import { requestedBackend } from "../../shared/rendererBackend.js";
import { replaceRenderer } from "../../shared/replaceRenderer.js";
import { bindBackendSelect } from "../shared/backendSelect.js";
import { mountExampleShell } from "../shared/exampleShell.js";
import { showModelCredits } from "../shared/modelCredits.js";
import {
  junkShop,
  littlestTokyo,
  placeExampleModel,
} from "../shared/models.js";
import { SplatMorph } from "./SplatMorph.js";

const shell = mountExampleShell({
  title: "Particle Morph",
  viewportLabel: "Particle transition between The Junk Shop and Littlest Tokyo",
  info: "Watch The Junk Shop dissolve into particles and reassemble as Littlest Tokyo. Drag the slider to explore the transition.",
});
showModelCredits(junkShop, littlestTokyo);
const play = document.querySelector("#play");
const playIcon = play.querySelector("path");
const timeline = document.querySelector("#timeline");
const clock = document.querySelector("#clock");
const selectBackend = bindBackendSelect(setBackend);
const scene = new Scene();
const camera = new PerspectiveCamera(45, 1, 0.08, 150);
const center = new Vector3(0, 2.6, 0);

const endpointHold = 1;
const travel = 4;
const duration = travel + 2 * endpointHold;
const cycleDuration = 2 * duration;
timeline.max = duration;
let cycleTime = 0;
let playing = true;
let previousTime;
let active;
let shop;
let city;
let morph;
let disposed = false;

function resetView() {
  const bounds = shop.getBoundingBox().applyMatrix4(shop.matrixWorld);
  const distance = 20 / Math.min(1, camera.aspect);
  const position = new Vector3()
    .setFromSphericalCoords(distance, MathUtils.degToRad(70), 0)
    .add(center);
  frameBounds(bounds, camera, active.controls, position, center);
  active.requestFrame();
}

function setPlaying(value) {
  playing = value;
  play.title = playing ? "Pause" : "Play";
  play.setAttribute("aria-label", play.title);
  playIcon.setAttribute(
    "d",
    playing ? "M5 4h5v16H5z M14 4h5v16h-5z" : "m7 4 13 8-13 8z",
  );
  previousTime = performance.now();
  active?.requestFrame();
}

function syncPlayback() {
  const elapsed = Math.min(cycleTime, cycleDuration - cycleTime);
  timeline.value = elapsed;
  clock.textContent = `${elapsed.toFixed(1)} / ${duration.toFixed(1)} s`;
  morph.progress = MathUtils.clamp((elapsed - endpointHold) / travel, 0, 1);
  morph.update(0);
}

function draw(time = performance.now()) {
  if (!morph || document.hidden) return;
  const ready = active.canDraw(draw, playing);
  if (ready) {
    if (playing) {
      cycleTime =
        (cycleTime + Math.max(0, time - previousTime) / 1000) % cycleDuration;
      syncPlayback();
    }
    previousTime = time;
    active.draw();
  }
  shell.stats.update(time, ready);
}

function clearModels() {
  play.disabled = timeline.disabled = true;
  morph?.dispose(active.splats);
  morph = undefined;
  for (const model of [shop, city]) {
    model?.removeFromParent();
    model?.dispose();
  }
  shop = city = undefined;
}

function load(file) {
  shell.showLoading(file);
  return new SplatMesh({
    url: file.url,
    fileName: file.name,
    blindData: false,
    onProgress: shell.loadProgress(file),
  });
}

async function setBackend(backend) {
  const next = await createRenderer(backend, scene, camera, () =>
    active?.requestFrame(),
  );
  await replaceRenderer(active, next, {
    toolbar: shell.toolbar,
    clearModel: clearModels,
    isDisposed: () => disposed,
    activate(state) {
      active = state;
      state.mount(shell.viewport);
      shell.bindCameraMode(state.controls);
    },
  });
  if (disposed) return;
  try {
    shop = load(junkShop);
    await shop.initialized;
    if (disposed) return;
    city = load(littlestTokyo);
    await city.initialized;
    if (disposed) return;

    placeExampleModel(shop, junkShop);
    placeExampleModel(city, littlestTokyo);

    scene.add(shop, city);
    morph = new SplatMorph({
      from: shop,
      to: city,
      center,
      duration: travel,
    });
    syncPlayback();
    resetView();
    await active.splats.update({ scene, camera });
    if (disposed) return;
    shell.showReady(
      { name: "The Junk Shop ↔ Littlest Tokyo" },
      shop.numSplats + city.numSplats,
    );
    play.disabled = timeline.disabled = false;
    previousTime = performance.now();
    active.renderer.setAnimationLoop((time) => {
      active.controls.update(time);
      draw(time);
    });
  } catch (error) {
    clearModels();
    if (!disposed) shell.showError(error);
  }
  return active.backend;
}

play.addEventListener("click", () => setPlaying(!playing));
timeline.addEventListener("input", () => {
  const elapsed = timeline.valueAsNumber;
  cycleTime = cycleTime < duration ? elapsed : cycleDuration - elapsed;
  setPlaying(false);
  syncPlayback();
});
shell.controlsReset.addEventListener("click", () => {
  cycleTime = 0;
  if (morph) syncPlayback();
  setPlaying(true);
  void selectBackend("webgpu");
});
shell.resetViewButton.addEventListener("click", resetView);
document.addEventListener("visibilitychange", () => {
  previousTime = performance.now();
});
window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  disposed = true;
  clearModels();
  shell.stats.dispose();
  active?.dispose();
});

const backend = requestedBackend({ useExamplePreference: true });
selectBackend(backend === "webgl" ? "webgl-fallback" : backend).catch(
  shell.showError,
);
