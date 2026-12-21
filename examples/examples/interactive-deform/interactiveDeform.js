import { SplatMesh } from "gaussian-splat-lite";
import { PerspectiveCamera, Scene, Vector3 } from "three";
import { createRenderer } from "../../shared/exampleRenderer.js";
import { requestedBackend } from "../../shared/rendererBackend.js";
import { replaceRenderer } from "../../shared/replaceRenderer.js";
import { bindBackendSelect } from "../shared/backendSelect.js";
import { mountExampleShell } from "../shared/exampleShell.js";
import { bindModelSelect } from "../shared/modelSelect.js";
import { frameExampleModel, placeExampleModel } from "../shared/models.js";
import { deformModifier } from "./deformModifier.js";
import { bindDrag } from "./dragDeform.js";

const shell = mountExampleShell({
  title: "Interactive Deform",
  viewportLabel: "Selected model with elastic drag deformation",
  info: "Drag with the middle mouse button to stretch the model. You can also Ctrl-drag or double-click and drag with the left or right button. Release to let it spring back.",
});
const selectedModel = bindModelSelect(() => loadModel().catch(shell.showError));
const camera = new PerspectiveCamera(45);
const scene = new Scene();
const settings = {};
const sliders = document.querySelectorAll("input[type=range]");

let active;
let mesh;
let drag;
let modelSize;
let disposed = false;

function applySettings() {
  for (const input of sliders) {
    settings[input.id] = input.valueAsNumber;
    document.querySelector(`output[for="${input.id}"]`).value =
      input.id === "radius" ? `${input.value}%` : input.value;
  }
  mesh.setParameter("pullRadius", (modelSize * settings.radius) / 100);
  // At the default strength, the grabbed point follows the pointer.
  mesh.setParameter("pullStrength", settings.strength / 5);
}

function resetView() {
  frameExampleModel(mesh, selectedModel(), camera, active.controls);
  active.requestFrame();
}

function clearModel() {
  active?.renderer.setAnimationLoop(null);
  drag?.dispose();
  drag = undefined;
  mesh?.removeFromParent();
  mesh?.dispose();
  mesh = undefined;
}

async function setBackend(backend) {
  const next = await createRenderer(backend, scene, camera, () =>
    active?.requestFrame(),
  );
  const keepView = Boolean(mesh);
  await replaceRenderer(active, next, {
    clearModel,
    toolbar: shell.toolbar,
    isDisposed: () => disposed,
    activate(state) {
      active = state;
      state.mount(shell.viewport);
      shell.bindCameraMode(state.controls);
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
  mesh = new SplatMesh({
    url: file.url,
    fileType: file.fileType,
    blindData: false,
    onProgress: shell.loadProgress(file),
  });
  await mesh.initialized;
  if (disposed) return;
  placeExampleModel(mesh, file);
  const size = mesh
    .getBoundingBox()
    .applyMatrix4(mesh.matrixWorld)
    .getSize(new Vector3());
  modelSize = Math.max(size.x, size.y, size.z);
  mesh.setShaderModifiers([deformModifier]);
  applySettings();
  scene.add(mesh);
  if (keepView) active.controls.setCamera(camera);
  else resetView();
  await active.splats.update({ scene, camera });
  if (disposed) return;
  shell.showReady(file, mesh.numSplats);
  drag = bindDrag(active, camera, mesh, settings);

  function draw(time = performance.now()) {
    const ready = active.canDraw(draw);
    if (ready) active.draw();
    shell.stats.update(time, ready);
  }
  active.renderer.setAnimationLoop((time) => {
    active.controls.update(time);
    drag.updateBounce(time);
    draw(time);
  });
}

const selectBackend = bindBackendSelect(setBackend);
for (const input of sliders) input.addEventListener("input", applySettings);
shell.resetViewButton.addEventListener("click", resetView);
shell.controlsReset.addEventListener("click", () => {
  for (const input of sliders) input.value = input.defaultValue;
  applySettings();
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
