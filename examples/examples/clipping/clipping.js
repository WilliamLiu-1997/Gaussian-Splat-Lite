import { SplatMesh } from "gaussian-splat-lite";
import { Box3, PerspectiveCamera, Scene, Vector3 } from "three";
import { createRenderer } from "../../shared/exampleRenderer.js";
import { requestedBackend } from "../../shared/rendererBackend.js";
import { replaceRenderer } from "../../shared/replaceRenderer.js";
import { bindBackendSelect } from "../shared/backendSelect.js";
import { mountExampleShell } from "../shared/exampleShell.js";
import { bindModelSelect } from "../shared/modelSelect.js";
import {
  frameExampleModel,
  junkShop,
  placeExampleModel,
} from "../shared/models.js";
import { createClippingBox } from "./clippingBox.js";

const shell = mountExampleShell({
  title: "Clipping",
  viewportLabel: "Model inside a resizable clipping box",
  info: "Drag a face handle or a corner cube to resize the clipping box. The opposite side stays fixed. Drag elsewhere to orbit.",
});
const selectedModel = bindModelSelect(loadModel, "tokyo");
const selectBackend = bindBackendSelect(setBackend);
const scene = new Scene();
const camera = new PerspectiveCamera(45);
const bounds = new Box3();
const center = new Vector3();
let active;
let model;
let clip;
let disposed = false;

function resetView() {
  const file = selectedModel();
  frameExampleModel(model, file, camera, active.controls);
  if (file === junkShop) {
    bounds.getCenter(center);
    camera.position
      .sub(center)
      .applyAxisAngle(camera.up, Math.PI / 6)
      .add(center);
    camera.lookAt(center);
    camera.updateMatrixWorld(true);
  }
  active.requestFrame();
}

function draw(time = performance.now()) {
  const ready = active.canDraw(draw);
  if (ready) active.draw();
  shell.stats.update(time, ready);
}

function clearModel() {
  model?.removeFromParent();
  model?.dispose();
  model = undefined;
}

async function setBackend(backend) {
  const next = await createRenderer(
    backend,
    scene,
    camera,
    () => active?.requestFrame(),
    {
      beforeDraw: () => clip.updateHandles(),
    },
  );
  await replaceRenderer(active, next, {
    toolbar: shell.toolbar,
    clearModel,
    isDisposed: () => disposed,
    activate(state) {
      clip?.dispose();
      active = state;
      state.splats.depthWrite = true;
      state.mount(shell.viewport);
      shell.bindCameraMode(state.controls);
      clip = createClippingBox(scene, camera, state);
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
    scene.add(model);
    model.getBoundingBox(true, bounds).applyMatrix4(model.matrixWorld);
    clip.fit(bounds);
    resetView();
    await active.splats.update({ scene, camera });
    if (disposed) return;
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

shell.resetViewButton.addEventListener("click", resetView);
shell.controlsReset.addEventListener("click", () => {
  clip.fit(bounds);
  void selectBackend("webgpu");
});
window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  disposed = true;
  clip?.dispose();
  clearModel();
  shell.stats.dispose();
  active?.dispose();
});

selectBackend(requestedBackend({ useExamplePreference: true })).catch(
  shell.showError,
);
