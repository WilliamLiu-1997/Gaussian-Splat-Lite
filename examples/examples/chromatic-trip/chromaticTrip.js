import { SplatMesh } from "gaussian-splat-lite";
import { PerspectiveCamera, Scene } from "three";
import { createRenderer } from "../../shared/exampleRenderer.js";
import { frameBounds } from "../../shared/frameBounds.js";
import { requestedBackend } from "../../shared/rendererBackend.js";
import { replaceRenderer } from "../../shared/replaceRenderer.js";
import { bindBackendSelect } from "../shared/backendSelect.js";
import { mountExampleShell } from "../shared/exampleShell.js";
import { junkShop as file } from "../shared/models.js";
import { tripModifier } from "./tripModifier.js";

const shell = mountExampleShell({
  title: "Chromatic Trip",
  viewportLabel: "Model with rippling geometry and shifting colors",
  info: "Waves of color roll through the scan as the shelves sway. Set the intensity to 0% to see the original scene.",
});
const selectBackend = bindBackendSelect(setBackend);
const scene = new Scene();
const camera = new PerspectiveCamera(45);
const strength = document.querySelector("#strength");
const strengthValue = document.querySelector("#strength-value");

let active;
let model;
let disposed = false;

function resetView() {
  const bounds = model.getBoundingBox().applyMatrix4(model.matrixWorld);
  frameBounds(bounds, camera, active.controls, {
    elevation: 20,
    maxDistance: 10,
  });
  active.requestFrame();
}

function drawFrame(time = performance.now()) {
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
  shell.showLoading(file);
  await loadModel().catch(shell.showError);
  return active.backend;
}

async function loadModel() {
  model = new SplatMesh({
    url: file.url,
    fileType: file.fileType,
    blindData: false,
    onProgress: shell.loadProgress(file),
  });
  await model.initialized;
  if (disposed) return;
  model.rotation.x = file.rotationX;
  model.updateMatrixWorld(true);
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
