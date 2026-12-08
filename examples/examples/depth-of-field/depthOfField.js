import { SplatMesh } from "gaussian-splat-lite";
import { PerspectiveCamera, Raycaster, Scene, Vector2 } from "three";
import { depthOfFieldOptions } from "../../shared/depthOfFieldOptions.js";
import { createRenderer } from "../../shared/exampleRenderer.js";
import { createRenderOptionsPanel } from "../../shared/renderOptionsPanel.js";
import { requestedBackend } from "../../shared/rendererBackend.js";
import { replaceRenderer } from "../../shared/replaceRenderer.js";
import { bindBackendSelect } from "../shared/backendSelect.js";
import { bindEditPress } from "../shared/editPress.js";
import { mountExampleShell } from "../shared/exampleShell.js";
import { bindModelSelect } from "../shared/modelSelect.js";
import {
  frameExampleModel,
  junkShop,
  placeExampleModel,
} from "../shared/models.js";

const focusHelp =
  "Drag with the middle mouse button to focus. You can also Ctrl-drag or double-click and drag with the left or right button. Left-drag to orbit, right-drag to pan.";
const shell = mountExampleShell({
  title: "Depth of Field",
  viewportLabel: "Selected model with adjustable depth of field",
  info: focusHelp,
});
const selectedModel = bindModelSelect(() => loadModel().catch(shell.showError));

const scene = new Scene();
const camera = new PerspectiveCamera(38, 1, 0.08, 120);
const ray = new Raycaster();
const pointer = new Vector2();
const selectBackend = bindBackendSelect(setBackend);
let active;
let model;
let disposed = false;

const settings = createRenderOptionsPanel({
  container: document.querySelector(".options-content"),
  groups: [{ ...depthOfFieldOptions, description: focusHelp }],
  onChange(property, value) {
    active.splats[property] = value;
    active.requestFrame();
  },
});

function resetLens() {
  settings.setValue("focusDistance", 14.1, { emit: true });
  settings.setValue("apertureRadius", 0.45, { emit: true });
}

function resetView() {
  const file = selectedModel();
  if (file === junkShop) {
    camera.position.set(0.35, 4.6, 14.04);
    camera.lookAt(-0.13, 2.3, 0.38);
    camera.updateMatrixWorld(true);
    active.controls.setCamera(camera);
  } else {
    frameExampleModel(model, file, camera, active.controls);
  }
  active.requestFrame();
}

function focusAt(event) {
  if (model?.parent !== scene) return;
  const bounds = active.renderer.domElement.getBoundingClientRect();
  pointer.set(
    ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
    1 - ((event.clientY - bounds.top) / bounds.height) * 2,
  );
  if (Math.abs(pointer.x) > 1 || Math.abs(pointer.y) > 1) return;
  ray.setFromCamera(pointer, camera);
  const [hit] = ray.intersectObject(model, false);
  if (hit) {
    const depth = -camera.worldToLocal(hit.point).z;
    settings.setValue("focusDistance", depth, { emit: true });
  }
}

function clearModel() {
  active?.renderer.setAnimationLoop(null);
  model?.removeFromParent();
  model?.dispose();
  model = undefined;
}

async function setBackend(backend) {
  const next = await createRenderer(backend, scene, camera, () =>
    active?.requestFrame(),
  );
  const keepView = Boolean(active);
  await replaceRenderer(active, next, {
    clearModel,
    toolbar: shell.toolbar,
    isDisposed: () => disposed,
    activate(state) {
      active = state;
      state.mount(shell.viewport);
      shell.bindCameraMode(state.controls);
      if (keepView) {
        state.controls.setCamera(camera);
        state.splats.focusDistance = settings.getValue("focusDistance");
        state.splats.apertureRadius = settings.getValue("apertureRadius");
      } else {
        resetLens();
      }
    },
  });
  if (disposed) return;

  await loadModel(keepView).catch(shell.showError);
  return active.backend;
}

async function loadModel(keepView = false) {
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
  scene.add(model);
  if (!keepView) resetView();
  await active.splats.update({ scene, camera });
  if (disposed) return;
  shell.showReady(file, model.numSplats);

  function draw(time = performance.now()) {
    const ready = active.canDraw(draw);
    if (ready) active.draw();
    shell.stats.update(time, ready);
  }
  active.renderer.setAnimationLoop((time) => {
    active.controls.update(time);
    draw(time);
  });
}

shell.viewport.addEventListener("contextmenu", (event) =>
  event.preventDefault(),
);
bindEditPress(shell.viewport, (event) => {
  if (event.target !== active?.renderer.domElement) return;
  event.stopImmediatePropagation();
  shell.viewport.setPointerCapture(event.pointerId);
  focusAt(event);
});
shell.viewport.addEventListener("pointermove", (event) => {
  if (shell.viewport.hasPointerCapture(event.pointerId)) focusAt(event);
});
shell.resetViewButton.addEventListener("click", resetView);
shell.controlsReset.addEventListener("click", () => {
  resetLens();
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
