import { SplatMesh } from "gaussian-splat-lite";
import * as THREE from "three";
import { createRenderer } from "../../shared/exampleRenderer.js";
import { frameBounds } from "../../shared/frameBounds.js";
import { requestedBackend } from "../../shared/rendererBackend.js";
import { replaceRenderer } from "../../shared/replaceRenderer.js";
import { bindBackendSelect } from "../shared/backendSelect.js";
import { mountExampleShell } from "../shared/exampleShell.js";
import { junkShop as file } from "../shared/models.js";
import { bindPerformanceMode } from "../shared/performanceMode.js";
import { createBlindObjectColors } from "./blindObjectColors.js";
import { createObjectInspection } from "./objectInspection.js";

const shell = mountExampleShell({
  title: "Blind Data",
  viewportLabel: "Interactive model",
  info: "This example uses splat labels to identify object parts and show each object in a distinct color.",
  summary: "Choose a renderer and toggle object colors.",
});
const { viewport, toolbar, stats } = shell;
const selectBackend = bindBackendSelect(setBackend);
const performanceMode = bindPerformanceMode((enabled) =>
  active.setPerformanceMode(enabled),
);
const objectColors = document.querySelector("#object-colors");

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45);

let active;
let model;
let inspection;
let colorEdit;
let disposed = false;

function requestRender() {
  active?.requestFrame();
  inspection?.invalidate();
}

function render(time) {
  active.controls.update(time);
  inspection?.update(time);
  drawFrame(time);
}

function drawFrame(time = performance.now()) {
  if (!active.canDraw(drawFrame)) {
    stats.update(time, false);
    return;
  }
  active.draw();
  stats.update(time, true);
}

function clearModel() {
  inspection?.dispose();
  inspection = null;
  objectColors.disabled = true;
  colorEdit = null;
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
    },
  });
  if (disposed) return;
  shell.showLoading(file);
  active.renderer.setAnimationLoop(render);
  await loadModel().catch(shell.showError);
  return active.backend;
}

function resetView() {
  const bounds = model.getBoundingBox().applyMatrix4(model.matrixWorld);
  frameBounds(bounds, camera, active.controls, {
    elevation: 20,
    maxDistance: 10,
  });
  requestRender();
}

async function loadModel() {
  model = new SplatMesh({
    url: file.url,
    fileName: file.name,
    fileType: file.fileType,
    blindData: true,
    onProgress: shell.loadProgress(file),
  });
  await model.initialized;
  if (disposed) return;

  model.rotation.x = file.rotationX;
  model.updateMatrixWorld(true);
  resetView();

  colorEdit = createBlindObjectColors(model.splats.extra.labeling.objects);
  colorEdit.visible = objectColors.checked;
  model.add(colorEdit);
  objectColors.disabled = false;
  scene.add(model);
  inspection = createObjectInspection({
    model,
    camera,
    viewport,
    requestRender,
  });
  shell.showReady(file, model.numSplats);
  requestRender();
}

function setObjectColors(enabled) {
  objectColors.checked = enabled;
  if (colorEdit) colorEdit.visible = enabled;
  document.querySelector('output[for="object-colors"]').value = enabled
    ? "On"
    : "Off";
  requestRender();
}

shell.resetViewButton.addEventListener("click", resetView);
shell.controlsReset.addEventListener("click", () => {
  setObjectColors(false);
  void selectBackend("webgpu");
});
objectColors.addEventListener("change", () =>
  setObjectColors(objectColors.checked),
);
window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  disposed = true;
  stats.dispose();
  clearModel();
  active?.dispose();
});

try {
  await selectBackend(requestedBackend({ useExamplePreference: true }));
} catch (error) {
  shell.showError(error);
}
