import { SplatMesh } from "gaussian-splat-lite";
import { PerspectiveCamera, Scene } from "three";
import { createRenderer } from "../../shared/exampleRenderer.js";
import { requestedBackend } from "../../shared/rendererBackend.js";
import { replaceRenderer } from "../../shared/replaceRenderer.js";
import { bindBackendSelect } from "../shared/backendSelect.js";
import { mountExampleShell } from "../shared/exampleShell.js";
import { bindModelSelect } from "../shared/modelSelect.js";
import { frameExampleModel, placeExampleModel } from "../shared/models.js";
import { tripModifier } from "./tripModifier.js";

const shell = mountExampleShell({
  title: "Chromatic Trip",
  viewportLabel: "Model with rippling geometry and shifting colors",
  info: "Each splat stretches and turns as waves of color pass through the scene. Set the intensity to 0% to see the original scene.",
});
const selectedModel = bindModelSelect(
  () => loadModel().catch(shell.showError),
  "tokyo",
);
const selectBackend = bindBackendSelect(setBackend);
const scene = new Scene();
const camera = new PerspectiveCamera(45);
const strength = document.querySelector("#strength");
const strengthValue = document.querySelector("#strength-value");

let active;
let model;
let disposed = false;

function resetView() {
  frameExampleModel(model, selectedModel(), camera, active.controls);
  active.requestFrame();
}

function drawFrame(time = performance.now()) {
  if (!model?.isInitialized) return;
  const animated = strength.valueAsNumber > 0;
  const ready = active.canDraw(drawFrame, animated);
  if (ready) {
    if (animated) model.setParameter("tripTime", time * 0.001);
    active.draw();
  }
  shell.stats.update(time, ready);
}

function clearModel() {
  strength.disabled = true;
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
      shell.bindCameraMode(state.controls);
    },
  });
  if (disposed) return;
  await loadModel().catch(shell.showError);
  return active.backend;
}

async function loadModel() {
  const file = selectedModel();
  clearModel();
  shell.showLoading(file);
  model = new SplatMesh({
    url: file.url,
    fileType: file.fileType,
    blindData: false,
    onProgress: shell.loadProgress(file),
  });
  await model.initialized;
  if (disposed) return;
  placeExampleModel(model, file);
  model.setShaderModifiers([tripModifier]);
  applyStrength();
  scene.add(model);
  resetView();
  await active.splats.update({ scene, camera });
  if (disposed) return;
  strength.disabled = false;
  shell.showReady(file, model.numSplats);
  active.renderer.setAnimationLoop((time) => {
    active.controls.update(time);
    drawFrame(time);
  });
}

function applyStrength() {
  strengthValue.value = `${strength.value}%`;
  model.setParameter("tripStrength", (strength.valueAsNumber / 100) * 0.5);
}

shell.resetViewButton.addEventListener("click", resetView);
strength.addEventListener("input", applyStrength);
shell.controlsReset.addEventListener("click", () => {
  strength.value = strength.defaultValue;
  applyStrength();
  void selectBackend("webgpu");
});
window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  disposed = true;
  shell.stats.dispose();
  clearModel();
  active?.dispose();
});

selectBackend(requestedBackend({ useExamplePreference: true })).catch(
  shell.showError,
);
