import { ProceduralSplats, SplatMesh } from "gaussian-splat-lite";
import {
  MathUtils,
  Matrix3,
  PerspectiveCamera,
  Scene,
  Vector2,
  Vector3,
  Vector4,
} from "three";
import { uniform } from "three/tsl";
import { createRenderer } from "../../shared/exampleRenderer.js";
import { showFileMeta } from "../../shared/fileMeta.js";
import { requestedBackend } from "../../shared/rendererBackend.js";
import { replaceRenderer } from "../../shared/replaceRenderer.js";
import { bindBackendSelect } from "../shared/backendSelect.js";
import { mountExampleShell } from "../shared/exampleShell.js";
import { createAir } from "../storm-meadow/air.js";
import { createDustModifier } from "../storm-meadow/dust.js";
import { bakeNoise, createNoiseMap } from "../storm-meadow/noiseMap.js";
import { createBird } from "./bird.js";
import { createClouds } from "./clouds.js";
import { createDayCycle } from "./dayCycle.js";
import { createField } from "./field.js";
import { createLight } from "./lighting.js";
import { preset } from "./preset.js";
import { createSky } from "./sky.js";
import { terrainHeight } from "./terrain.js";
import { createView } from "./view.js";

// Keep the whole texture resident while only submitting the current prefix.
class HighGrass extends ProceduralSplats {
  count = preset.highGrass;

  getNumSplats() {
    return Math.min(this.count, this.numSplats);
  }
}

const file = { name: "Infinite Meadow", size: 0 };
const shell = mountExampleShell({
  title: file.name,
  cameraModes: false,
  viewportLabel:
    "Steer a seagull over windblown grass and rolling hills by day or night",
  info: "Fly a seagull over rolling grassland, clouds and drifting seeds. As you climb, the scene grows from 3 million to 4 million splats.",
});
document.querySelector(".statusbar").insertAdjacentHTML(
  "beforeend",
  `<div class="scene-credits">
    <span>Inspired by <a href="https://webgpu.toys/meadow/" target="_blank" rel="noreferrer">Meadow</a> by <a href="https://bizar.ro/" target="_blank" rel="noreferrer">Luis Bizarro</a></span>
  </div>`,
);
const selectBackend = bindBackendSelect(setBackend);
const fileMeta = document.querySelector("#file-meta");
const scene = new Scene();
const camera = new PerspectiveCamera(
  55,
  1,
  0.1,
  preset.cloudSpan * preset.cloudScale,
);
const cruise = document.querySelector("#cruise");
const basis = new Matrix3(),
  halfView = new Vector2(),
  ahead = new Vector2();
const forward = new Vector3();
const origins = uniform(new Vector4(0, 0, 0, 0));
const gale = document.querySelector("#gale");
const sent = new Vector4(-99, -99, -99, -99);
let active, worker, meadow, highGrass, dust, clouds, view, bird;
let noise, sky, dayCycle, light, cloudLayer, air;
let modifiers;
let disposed = false;
let clock = 13;
let lastTime;

function setField(name, value) {
  meadow.setParameter(name, value);
  highGrass.setParameter(name, value);
}

function setWeather(name, value) {
  setField(name, value);
  dust.setParameter(name, value);
}

function updateCruise() {
  document.querySelector('output[for="cruise"]').value = `${cruise.value} m/s`;
}

function updateGale() {
  const value = gale.valueAsNumber;
  document.querySelector('output[for="gale"]').value = value.toFixed(2);
  if (air) {
    const strength = value * 1.2;
    air.setStrength(strength, clock);
    bird.wake.wind = strength * preset.wind.speed * 0.16;
    setWeather("gale", strength);
  }
}

function sendGust() {
  if (lastTime === undefined) return;
  const [wx, , wz] = preset.wind.direction;
  const d = camera.position.x * wx + camera.position.z * wz;
  const { value } = origins;
  value.set(d, value.x, value.y, value.z);
  sent.set(clock, sent.x, sent.y, sent.z);
  setWeather("sent", sent);
}

function updateField() {
  const { x, z } = camera.position;
  meadow.position.set(x, 0, z);
  highGrass.splats.count = view.grassCount;
  highGrass.setParameter("extraCount", highGrass.splats.count);

  const span = 4 * preset.dustSpan;
  dust.position.set(
    Math.round(x / span) * span,
    0,
    Math.round(z / span) * span,
  );
  setWeather("observer", camera.position);
  const half = Math.tan(MathUtils.degToRad(camera.fov / 2));
  camera.getWorldDirection(forward);
  setField("viewBasis", basis.setFromMatrix4(camera.matrixWorldInverse));
  // Leave room for banking while a WebGL sort is still in progress.
  halfView.set(half * camera.aspect, half);
  if (active.backend === "webgl-fallback")
    halfView.multiplyScalar(active.splats.clipXY);
  setField("halfView", halfView);
  setField("ahead", ahead.set(forward.x, forward.z).multiplyScalar(0.28));
  active.splats.focusDistance = view.distance;
  const horizon = view.horizon;
  sky.extinction.value = -0.0056 * Math.min(1, 768 / horizon);
  setField("horizon", horizon);
  sky.dip.value = camera.position.y / horizon;
  cloudLayer.update(clouds, camera.position, clock);
  setField("pixel", (2 * half) / active.renderer.domElement.height);
  setWeather("clock", clock);
  setWeather("eye", camera.position);
}

function draw(time = performance.now()) {
  if (disposed || lastTime === undefined || document.hidden) return;
  const ready = active.canDraw(draw, true);
  if (ready) {
    const dt = MathUtils.clamp((time - lastTime) / 1000, 0, 0.05);
    clock += dt;
    lastTime = time;
    dayCycle.update(dt);
    view.update(dt);
    air.update(clock);
    updateField();
    active.draw();
  }
  if (shell.stats.update(time, ready))
    showFileMeta(fileMeta, file, preset.splats + view.grassCount);
}

function stop() {
  lastTime = undefined;
  active.renderer.setAnimationLoop(null);
  scene.backgroundNode = null;
  for (const [, ...meshes] of modifiers)
    for (const mesh of meshes) mesh.setShaderModifiers([]);
}

async function setBackend(backend) {
  const next = await createRenderer(
    backend,
    scene,
    camera,
    () => active?.requestFrame(),
    { cameraControls: false, onResize: () => view.update(0) },
  );
  await replaceRenderer(active, next, {
    clearModel: stop,
    toolbar: shell.toolbar,
    isDisposed: () => disposed,
    activate(state) {
      active = state;
      state.mount(shell.viewport);
      state.splats.sortRadial = true;
      state.splats.minPixelRadius = 0;
      state.splats.preBlurAmount = 0.07;
      state.splats.apertureRadius = 0.004;
    },
  });
  if (disposed) return;
  shell.showLoading(file);
  shell.setLoadingDetail("Preparing wind and light…");
  dayCycle.update(0);
  scene.backgroundNode = cloudLayer.background;
  view.update(0);
  air.update(clock);
  await Promise.all(
    modifiers.map(([modifier]) =>
      active.splats.prepareShaderModifiers([modifier]),
    ),
  );
  if (disposed) return;
  for (const [modifier, ...meshes] of modifiers)
    for (const mesh of meshes) mesh.setShaderModifiers([modifier]);
  updateField();

  // Reserve the full sort budget before the first climb.
  highGrass.splats.count = preset.highGrass;
  await active.splats.shrinkResources({ scene, camera });
  if (disposed) return;
  highGrass.splats.count = view.grassCount;
  await active.splats.update({ scene, camera });
  if (disposed) return;
  shell.showReady(file, preset.splats + view.grassCount);
  lastTime = performance.now();
  active.renderer.setAnimationLoop(draw);
  return active.backend;
}

async function load() {
  shell.showLoading(file);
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
  shell.setLoadingDetail("Preparing splats…");
  meadow = new SplatMesh({ splats: new ProceduralSplats(data.grass) });
  highGrass = new SplatMesh({ splats: new HighGrass(data.highGrass) });
  dust = new SplatMesh({ splats: new ProceduralSplats(data.dust) });
  clouds = new SplatMesh({ splats: new ProceduralSplats(data.clouds) });
  clouds.scale.setScalar(preset.cloudScale);
  sky = createSky();
  bird = createBird(data.bird, sky);
  await Promise.all([
    meadow.initialized,
    highGrass.initialized,
    dust.initialized,
    clouds.initialized,
    bird.initialized,
  ]);
  if (disposed) return;
  meadow.add(highGrass);
  scene.add(meadow, dust, clouds, bird.body);

  const at = terrainHeight(data.terrain);
  noise = createNoiseMap(bakeNoise(256, 32));
  dayCycle = createDayCycle(sky);
  light = createLight(data.terrain, noise, sky);
  air = createAir(preset, noise, origins);
  cloudLayer = createClouds(data, sky, air);
  modifiers = [
    [createField(light, air, bird.wake), meadow, highGrass],
    [createDustModifier(light, air, bird.wake, preset), dust],
    [cloudLayer.modifier, clouds],
    [bird.modifier, bird.mesh],
    [bird.slipstream.modifier, bird.slipstream.mesh],
  ];
  view = createView(camera, shell.viewport, at, cruise, bird);
  updateGale();

  const backend = requestedBackend({ useExamplePreference: true });
  await selectBackend(backend === "webgl" ? "webgl-fallback" : backend);
}

function resetCruise() {
  cruise.value = cruise.defaultValue;
  updateCruise();
}
shell.resetViewButton.addEventListener("click", () => {
  resetCruise();
  view.reset();
});
cruise.addEventListener("input", updateCruise);
updateCruise();
gale.addEventListener("input", updateGale);
window.addEventListener("keydown", (event) => {
  if (event.code !== "Space" || event.target.closest?.("button, input, select"))
    return;
  event.preventDefault();
  if (!event.repeat) sendGust();
});
shell.controlsReset.addEventListener("click", () => {
  resetCruise();
  dayCycle.reset();
  gale.value = gale.defaultValue;
  updateGale();
  void selectBackend("webgpu");
});
window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  disposed = true;
  worker?.terminate();
  view?.dispose();
  if (active) stop();
  bird?.dispose();
  for (const mesh of [meadow, highGrass, dust, clouds]) {
    mesh?.removeFromParent();
    mesh?.dispose();
  }
  for (const item of [noise, sky, light, cloudLayer, air]) item?.dispose();
  shell.stats.dispose();
  active?.dispose();
});
updateGale();
load().catch(shell.showError);
