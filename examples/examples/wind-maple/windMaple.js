import { ProceduralSplats, SplatMesh } from "gaussian-splat-lite";
import { MathUtils, PerspectiveCamera, Scene, Vector3 } from "three";
import { createRenderer } from "../../shared/exampleRenderer.js";
import { requestedBackend } from "../../shared/rendererBackend.js";
import { replaceRenderer } from "../../shared/replaceRenderer.js";
import { bindBackendSelect } from "../shared/backendSelect.js";
import { mountExampleShell } from "../shared/exampleShell.js";
import { createMapleOrbit } from "./orbit.js";
import { createPanorama } from "./panorama.js";
import { createSunlight } from "./sunlight.js";
import { windMap, windModifier } from "./wind.js";

const file = { name: "Maple in the Wind", size: 0 };
const shell = mountExampleShell({
  title: file.name,
  cameraModes: false,
  viewportLabel: "A red maple and windblown grass in an autumn clearing",
  info: "Two million procedural splats form the maple and meadow. Change the sun direction under Controls to see the moving canopy cast shadows through the mist.",
});
const selectBackend = bindBackendSelect(setBackend);
const scene = new Scene();
const camera = new PerspectiveCamera(38.6, 1, 0.035, 150);
const orbit = createMapleOrbit(camera, shell.viewport);
const direction = new Vector3();
const azimuth = document.querySelector("#azimuth");
const elevation = document.querySelector("#elevation");
let active, worker, model, shadow, forest, light, panorama;
let disposed = false;
let clock = 1.2;
let lastTime;

function updateSun() {
  for (const input of [azimuth, elevation]) {
    document.querySelector(`output[for="${input.id}"]`).value =
      `${input.value}°`;
  }
  const bearing = MathUtils.degToRad(azimuth.valueAsNumber);
  const height = MathUtils.degToRad(elevation.valueAsNumber);
  direction.set(
    Math.sin(bearing) * Math.cos(height),
    Math.sin(height),
    -Math.cos(bearing) * Math.cos(height),
  );
  active?.requestFrame();
}

function beforeDraw() {
  camera.updateMatrixWorld();
  const distance = orbit.radius;
  active.splats.focusDistance = distance;
  active.splats.apertureRadius = Math.min(
    0.015,
    distance * 0.00145,
    1.02 / camera.fov,
  );
  model.setParameter("clock", clock);
  light.update(camera, clock, direction);
}

function draw(time = performance.now()) {
  if (disposed || lastTime === undefined || document.hidden) return;
  const ready = active.canDraw(draw, true);
  if (ready) {
    const dt = MathUtils.clamp((time - lastTime) / 1000, 0, 0.05);
    clock += dt;
    lastTime = time;
    orbit.update(dt);
    active.draw();
  }
  shell.stats.update(time, ready);
}

function clearLighting() {
  lastTime = undefined;
  active.renderer.setAnimationLoop(null);
  scene.backgroundNode = null;
  model.setShaderModifiers([]);
  light?.dispose();
  panorama?.dispose();
}

async function setBackend(backend) {
  const next = await createRenderer(
    backend,
    scene,
    camera,
    () => active?.requestFrame(),
    {
      beforeDraw,
      cameraControls: false,
      onResize: orbit.resize,
    },
  );
  await replaceRenderer(active, next, {
    clearModel: clearLighting,
    toolbar: shell.toolbar,
    isDisposed: () => disposed,
    activate(state) {
      active = state;
      state.mount(shell.viewport);
      state.splats.minPixelRadius = 0;
      state.splats.preBlurAmount = 0.18;
    },
  });
  if (disposed) return;
  shell.showLoading(file);
  shell.setLoadingDetail("Preparing sunlight and wind…");
  light = createSunlight(active.renderer, shadow);
  panorama = createPanorama(forest, light);
  scene.backgroundNode = panorama.background;
  const modifier = windModifier(light);
  beforeDraw();
  await active.splats.prepareShaderModifiers([modifier]);
  if (disposed) return;
  model.setShaderModifiers([modifier]);
  await active.splats.update({ scene, camera });
  if (disposed) return;
  shell.showReady(file, model.numSplats);
  lastTime = performance.now();
  active.renderer.setAnimationLoop(draw);
  return active.backend;
}

async function load() {
  shell.showLoading(file);
  shell.setLoadingDetail("Growing the maple and meadow…");
  // Keep a small shadow proxy and the panorama. ProceduralSplats takes
  // ownership of the five large attribute buffers and can serve either backend.
  const data = await new Promise((resolve, reject) => {
    worker = new Worker(new URL("./generate.worker.js", import.meta.url), {
      type: "module",
    });
    worker.onmessage = ({ data }) =>
      data instanceof Error ? reject(data) : resolve(data);
    worker.onerror = (event) => reject(new Error(event.message));
    worker.postMessage(null);
  }).finally(() => worker.terminate());
  if (disposed) return;
  shadow = data.shadow;
  forest = data.forest;
  shell.setLoadingDetail("Preparing splats…");
  model = new SplatMesh({ splats: new ProceduralSplats(data.splats) });
  await model.initialized;
  if (disposed) return;
  scene.add(model);
  const backend = requestedBackend({ useExamplePreference: true });
  await selectBackend(backend === "webgl" ? "webgl-fallback" : backend);
}
shell.resetViewButton.addEventListener("click", orbit.reset);
azimuth.addEventListener("input", updateSun);
elevation.addEventListener("input", updateSun);
shell.controlsReset.addEventListener("click", () => {
  azimuth.value = azimuth.defaultValue;
  elevation.value = elevation.defaultValue;
  updateSun();
  void selectBackend("webgpu");
});
window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  disposed = true;
  worker?.terminate();
  orbit.dispose();
  if (active) clearLighting();
  model?.removeFromParent();
  model?.dispose();
  windMap.dispose();
  shell.stats.dispose();
  active?.dispose();
});
updateSun();
load().catch(shell.showError);
