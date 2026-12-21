import { SplatMesh } from "gaussian-splat-lite";
import {
  ColorManagement,
  DirectionalLight,
  HemisphereLight,
  LinearSRGBColorSpace,
  MathUtils,
  PerspectiveCamera,
  Scene,
} from "three";
import { createRenderer } from "../../shared/exampleRenderer.js";
import { requestedBackend } from "../../shared/rendererBackend.js";
import { replaceRenderer } from "../../shared/replaceRenderer.js";
import { bindBackendSelect } from "../shared/backendSelect.js";
import { mountExampleShell } from "../shared/exampleShell.js";
import { bindModelSelect } from "../shared/modelSelect.js";
import {
  frameExampleModel,
  junkShop,
  littlestTokyo,
  placeExampleModel,
} from "../shared/models.js";
import { createPlanarMirror } from "./planarMirror.js";

const shell = mountExampleShell({
  title: "Mirror",
  viewportLabel: "Model reflected in a standing mirror",
  info: "Orbit the model to see its other side in the mirror. Turn the mirror in Controls to change the reflection.",
});
const angle = document.querySelector("#angle");
const angleValue = document.querySelector('output[for="angle"]');
const selectedModel = bindModelSelect(loadModel);
const selectBackend = bindBackendSelect(setBackend);
const scene = new Scene();
const camera = new PerspectiveCamera(45);
const light = new DirectionalLight(0xffead7, 2);
light.position.set(-3, 5, 4);
scene.add(light, new HemisphereLight(0xe0efff, 0x646067, 1.7));

let active;
let model;
let mirror;
let drawing = false;
let disposed = false;

function resetView() {
  const file = selectedModel();
  frameExampleModel(model, file, camera, active.controls);
  if (file === junkShop) {
    const distance = 13.5 / Math.min(1, camera.aspect);
    camera.position.setFromSphericalCoords(distance, Math.PI / 3, -Math.PI / 4);
    camera.position.y += 1;
    camera.lookAt(0, 1, 0);
    camera.updateMatrixWorld(true);
  }
  active.requestFrame();
}

function applyAngle() {
  angleValue.value = `${angle.value}°`;
  if (!mirror) return;
  const baseAngle = selectedModel() === littlestTokyo ? 57 : -125;
  mirror.group.rotation.y = MathUtils.degToRad(baseAngle + angle.valueAsNumber);
  active.requestFrame();
}

async function draw(time = performance.now()) {
  if (!mirror || drawing) return;
  if (!active.canDraw(draw, mirror.needsRender)) {
    shell.stats.update(time, false);
    return;
  }

  const current = mirror;
  drawing = true;
  try {
    await current.update(camera);
    if (current !== mirror) return;
    active.draw();
  } catch (error) {
    if (current !== mirror) return;
    active.renderer.setAnimationLoop(null);
    shell.showError(error);
  } finally {
    drawing = false;
  }
  shell.stats.update(time, true);
}

function clearModel() {
  angle.disabled = true;
  mirror?.dispose();
  mirror = null;
  model?.removeFromParent();
  model?.dispose();
  model = null;
}

async function setBackend(backend) {
  const next = await createRenderer(backend, scene, camera, () =>
    active?.requestFrame(),
  );
  await replaceRenderer(active, next, {
    toolbar: shell.toolbar,
    clearModel,
    isDisposed: () => disposed,
    activate(state) {
      active = state;
      state.mount(shell.viewport);
      ColorManagement.workingColorSpace = LinearSRGBColorSpace;
      shell.bindCameraMode(state.controls);
    },
  });
  if (disposed) return;
  await loadModel();
  return active.backend;
}

async function loadModel() {
  const file = selectedModel();
  clearModel();
  shell.showLoading(file);
  try {
    model = new SplatMesh({
      url: file.url,
      fileType: file.fileType,
      blindData: false,
      onProgress: shell.loadProgress(file),
    });
    await model.initialized;
    if (disposed) return;
    placeExampleModel(model, file);
    model.layers.enable(1);
    scene.add(model);
    mirror = createPlanarMirror(active, scene);
    if (file === littlestTokyo) mirror.group.position.set(-7, 2.4, 2.5);
    applyAngle();
    resetView();
    await active.splats.update({ scene, camera });
    if (disposed) return;
    await mirror.update(camera);
    if (disposed) return;
    angle.disabled = false;
    shell.showReady(file, model.numSplats);
    active.renderer.setAnimationLoop((time) => {
      active.controls.update(time);
      draw(time);
    });
  } catch (error) {
    clearModel();
    if (!disposed) shell.showError(error);
  }
}

angle.addEventListener("input", applyAngle);
shell.resetViewButton.addEventListener("click", resetView);
shell.controlsReset.addEventListener("click", () => {
  angle.value = angle.defaultValue;
  applyAngle();
  void selectBackend("webgpu");
});
window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  disposed = true;
  clearModel();
  shell.stats.dispose();
  active?.dispose();
});

selectBackend(requestedBackend({ useExamplePreference: true })).catch(
  shell.showError,
);
