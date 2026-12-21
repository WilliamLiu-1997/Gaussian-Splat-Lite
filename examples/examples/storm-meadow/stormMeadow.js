import { ProceduralSplats, SplatMesh } from "gaussian-splat-lite";
import { MathUtils, PerspectiveCamera, Scene, Vector4 } from "three";
import { createRenderer } from "../../shared/exampleRenderer.js";
import { requestedBackend } from "../../shared/rendererBackend.js";
import { replaceRenderer } from "../../shared/replaceRenderer.js";
import { bindBackendSelect } from "../shared/backendSelect.js";
import { mountExampleShell } from "../shared/exampleShell.js";
import { createAir } from "./air.js";
import { createDustModifier } from "./dust.js";
import { createHand } from "./hand.js";
import { createLight } from "./light.js";
import { bakeNoise, createNoiseMap } from "./noiseMap.js";
import { preset } from "./preset.js";
import { createSky } from "./sky.js";
import { sampler } from "./terrain.js";
import { createView } from "./view.js";
import { createWake } from "./wake.js";
import { createGrassModifier } from "./wind.js";

const file = { name: "Storm Meadow", size: 0 };
const shell = mountExampleShell({
  title: file.name,
  cameraModes: false,
  viewportLabel:
    "Windblown grass on dunes above a grey sea, under a breaking storm sky",
  info: "3 million procedural splats form the dunes, grass, dust and drifting seeds. Move across the grass to comb it, hold to part it, drag to circle the dunes, or press Space for a gust.",
});
document.querySelector(".statusbar").insertAdjacentHTML(
  "beforeend",
  `<div class="scene-credits">
    <span>Inspired by <a href="https://webgpu.toys/meadow/" target="_blank" rel="noreferrer">Meadow</a> by <a href="https://bizar.ro/" target="_blank" rel="noreferrer">Luis Bizarro</a></span>
  </div>`,
);
const selectBackend = bindBackendSelect(setBackend);
const scene = new Scene();
const camera = new PerspectiveCamera(preset.fov, 1, 0.5, 600);
const reach = 2 * (preset.shore + preset.far);
const gale = document.querySelector("#gale");
const sent = new Vector4(-99, -99, -99, -99);
let active, worker, meadow, dust, view, hand;
let noise, clouds, waves, slopes, light, wake, sky;
let grass, motes;
let disposed = false;
// Open as the first gust reaches the foreground.
let clock = 13;
let lastTime;

function setWeather(name, value) {
  meadow.setParameter(name, value);
  dust.setParameter(name, value);
}

function updateGale() {
  const value = gale.valueAsNumber;
  document.querySelector('output[for="gale"]').value = value.toFixed(2);
  if (sky) {
    const strength = value * 1.2;
    sky.gale.value = strength;
    setWeather("gale", strength);
  }
}

function sendGust() {
  if (lastTime === undefined) return;
  sent.set(clock, sent.x, sent.y, sent.z);
  setWeather("sent", sent);
}

function draw(time = performance.now()) {
  if (disposed || lastTime === undefined || document.hidden) return;
  const ready = active.canDraw(draw, true);
  if (ready) {
    const dt = MathUtils.clamp((time - lastTime) / 1000, 0, 0.05);
    clock += dt;
    lastTime = time;
    view.update(dt);
    hand.update(dt, time);
    wake.update(dt);
    setWeather("clock", clock);
    setWeather("eye", camera.position);
    meadow.setParameter(
      "pixel",
      MathUtils.degToRad(camera.fov) / active.renderer.domElement.height,
    );
    sky.time.value = clock;
    active.draw();
  }
  shell.stats.update(time, ready);
}

function stop() {
  lastTime = undefined;
  active.renderer.setAnimationLoop(null);
  scene.backgroundNode = null;
  meadow.setShaderModifiers([]);
  dust.setShaderModifiers([]);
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
      state.splats.minPixelRadius = 0;
      state.splats.preBlurAmount = 0.07;
      state.splats.focusDistance = preset.distance;
      state.splats.apertureRadius = 0.009;
    },
  });
  if (disposed) return;
  shell.showLoading(file);
  shell.setLoadingDetail("Preparing wind and light…");
  scene.backgroundNode = sky.background;
  view.update(0);
  await Promise.all([
    active.splats.prepareShaderModifiers([grass]),
    active.splats.prepareShaderModifiers([motes]),
  ]);
  if (disposed) return;
  meadow.setShaderModifiers([grass]);
  dust.setShaderModifiers([motes]);
  await active.splats.update({ scene, camera });
  if (disposed) return;
  shell.showReady(file, meadow.numSplats + dust.numSplats);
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
    worker.postMessage(preset);
  }).finally(() => worker.terminate());
  if (disposed) return;
  shell.setLoadingDetail("Preparing splats…");
  meadow = new SplatMesh({ splats: new ProceduralSplats(data.meadow) });
  dust = new SplatMesh({ splats: new ProceduralSplats(data.dust) });
  await Promise.all([meadow.initialized, dust.initialized]);
  if (disposed) return;
  scene.add(meadow, dust);

  const at = sampler(data.terrain);
  noise = createNoiseMap(bakeNoise(256, 32));
  clouds = createNoiseMap(data.clouds);
  waves = createNoiseMap(data.waves);
  slopes = createNoiseMap(data.slopes);
  light = createLight(preset, data.terrain, noise);
  wake = createWake(preset);
  const air = createAir(preset, noise);
  sky = createSky(preset, air, { clouds, waves, slopes });
  grass = createGrassModifier(light, air, wake);
  motes = createDustModifier(light, air, wake, preset.sea);
  view = createView(camera, shell.viewport, preset, at);
  hand = createHand(
    camera,
    shell.viewport,
    wake,
    at,
    reach,
    () => view.looking,
  );
  updateGale();

  const backend = requestedBackend({ useExamplePreference: true });
  await selectBackend(backend === "webgl" ? "webgl-fallback" : backend);
}

shell.resetViewButton.addEventListener("click", () => view.reset());
gale.addEventListener("input", updateGale);
window.addEventListener("keydown", (event) => {
  if (event.code !== "Space" || event.target.closest?.("button, input, select"))
    return;
  event.preventDefault();
  if (!event.repeat) sendGust();
});
shell.controlsReset.addEventListener("click", () => {
  gale.value = gale.defaultValue;
  updateGale();
  void selectBackend("webgpu");
});
window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  disposed = true;
  worker?.terminate();
  view?.dispose();
  hand?.dispose();
  if (active) stop();
  for (const mesh of [meadow, dust]) {
    mesh?.removeFromParent();
    mesh?.dispose();
  }
  for (const item of [noise, clouds, waves, slopes, light, wake])
    item?.dispose();
  shell.stats.dispose();
  active?.dispose();
});
updateGale();
load().catch(shell.showError);
