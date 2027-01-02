import {
  ColorManagement,
  LinearSRGBColorSpace,
  PerspectiveCamera,
  Scene,
} from "three";
import { createRenderer } from "../../shared/exampleRenderer.js";
import { requestedBackend } from "../../shared/rendererBackend.js";
import { replaceRenderer } from "../../shared/replaceRenderer.js";
import { bindBackendSelect } from "../shared/backendSelect.js";
import { mountExampleShell } from "../shared/exampleShell.js";
import { createOrbit } from "./engine/orbit.js";
import { createStage } from "./engine/stage.js";
import { createPlayback } from "./playback.js";
import { view } from "./show/metres.js";

const file = { name: "Hanabi Fireworks", size: 0 };
const shell = mountExampleShell({
  title: file.name,
  cameraModes: false,
  viewportLabel: "Fireworks above a line of launch racks",
  info: "A ten-minute loop inspired by Japanese fireworks festivals and Sydney New Year’s Eve. Drag to orbit, pinch or scroll to zoom, and use Controls to adjust sound or scrub the timeline.",
});
const params = new URLSearchParams(location.search);
const selectBackend = bindBackendSelect(setBackend);
const backendPicker = document.querySelector("#backend");
const count = document.querySelector("#count");
const countLabel = document.querySelector('output[for="count"]');
const scene = new Scene();
const camera = new PerspectiveCamera(
  (2 * Math.atan(view.halfTan) * 180) / Math.PI,
  1,
  view.near,
  view.far,
);
camera.position.set(0, view.eye, view.distance);
let active, stage;
let disposed = false;
let running = false;
const invalidate = () => active?.requestFrame();
const orbit = createOrbit(camera, shell.viewport, invalidate);
const playback = createPlayback(params, invalidate);

function draw(time = performance.now()) {
  if (!running || document.hidden) return;
  const ready = active.canDraw(draw, playback.playing);
  if (ready) active.draw(stage);
  shell.stats.update(time, ready);
}

function stop() {
  running = false;
  playback.suspend();
  active.renderer.setAnimationLoop(null);
}

async function prepare(initial) {
  shell.showLoading(file);
  shell.setLoadingDetail(
    initial ? "Preparing firework shaders…" : "Allocating splats…",
  );
  if (initial) await stage.prepare(count.valueAsNumber);
  else await stage.setCount(count.valueAsNumber);
  if (disposed) return;
  stage.update(playback.time, playback.firstLap);
  await active.splats.update({ scene, camera });
  if (disposed) return;
  shell.showReady(file, count.valueAsNumber);
  active.requestFrame();
  running = true;
  active.renderer.setAnimationLoop(draw);
}

async function setBackend(backend) {
  count.disabled = true;
  try {
    const next = await createRenderer(backend, scene, camera, invalidate, {
      cameraControls: false,
      maxPixelRatio: 2.5,
      onResize: () => stage.resize(),
      beforeDraw() {
        orbit.update();
        playback.tick(performance.now(), camera);
        stage.update(playback.time, playback.firstLap);
      },
    });
    await replaceRenderer(active, next, {
      toolbar: shell.toolbar,
      isDisposed: () => disposed,
      clearModel() {
        stop();
        stage.dispose();
      },
      activate(state) {
        active = state;
        stage = createStage(state, scene, camera);
        state.mount(shell.viewport);
        // The lens applies exposure and the display transfer after linear HDR blending.
        ColorManagement.workingColorSpace = LinearSRGBColorSpace;
      },
    });
    if (disposed) return;
    await prepare(true);
    return active.backend;
  } finally {
    count.disabled = false;
  }
}

function showCount() {
  countLabel.value = count.valueAsNumber.toLocaleString("en-US");
}

async function changeCount() {
  count.disabled = backendPicker.disabled = shell.controlsReset.disabled = true;
  stop();
  try {
    await prepare(false);
  } catch (error) {
    if (!disposed) shell.showError(error);
  } finally {
    count.disabled =
      backendPicker.disabled =
      shell.controlsReset.disabled =
        false;
  }
}

const resetView = () => orbit.reset();
shell.resetViewButton.addEventListener("click", resetView);
shell.viewport.addEventListener("dblclick", resetView);
count.addEventListener("input", showCount);
count.addEventListener("change", changeCount);
shell.controlsReset.addEventListener("click", () => {
  resetView();
  playback.reset();
  const changed = count.value !== count.defaultValue;
  count.value = count.defaultValue;
  showCount();
  if (changed && active.backend === "webgpu") void changeCount();
  else void selectBackend("webgpu");
});

document.addEventListener("keydown", (event) => {
  if (
    !running ||
    event.repeat ||
    event.metaKey ||
    event.altKey ||
    event.ctrlKey
  )
    return;
  if (event.code === "Space" && !event.target.closest("button,input,select")) {
    event.preventDefault();
    document.querySelector("#play").click();
  }
  if (event.code === "KeyR") resetView();
});
window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  disposed = true;
  if (active) stop();
  playback.dispose();
  orbit.dispose();
  stage?.dispose();
  shell.stats.dispose();
  void active?.dispose();
});

if (Math.min(screen.width, screen.height) <= 700)
  count.defaultValue = count.min;
showCount();
shell.showLoading(file);
const backend = requestedBackend({ useExamplePreference: true });
selectBackend(backend === "webgl" ? "webgl-fallback" : backend).catch(
  shell.showError,
);
