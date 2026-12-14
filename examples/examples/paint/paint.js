import { SplatMesh } from "gaussian-splat-lite";
import { Color, PerspectiveCamera, Scene } from "three";
import { createRenderer } from "../../shared/exampleRenderer.js";
import { requestedBackend } from "../../shared/rendererBackend.js";
import { replaceRenderer } from "../../shared/replaceRenderer.js";
import { bindBackendSelect } from "../shared/backendSelect.js";
import { mountExampleShell } from "../shared/exampleShell.js";
import { bindModelSelect } from "../shared/modelSelect.js";
import { frameExampleModel, placeExampleModel } from "../shared/models.js";
import { bindBrush } from "./brushInput.js";
import { createPaintLayer } from "./paintLayer.js";

const shell = mountExampleShell({
  title: "Paint",
  viewportLabel: "Paint on the selected model",
  info: "Drag with the middle mouse button to paint. You can also Ctrl-drag or double-click and drag with the left or right button. Brush over the same spot to build up color.",
});
const selectedModel = bindModelSelect(() => loadModel().catch(shell.showError));
const layers = new Map();
const scene = new Scene();
const camera = new PerspectiveCamera(45);
const color = document.querySelector("#paint-color");
const radius = document.querySelector("#radius");
const strength = document.querySelector("#strength");
const samples = [];
let strokeVersion = 0;
const selectBackend = bindBackendSelect(setBackend);
let active;
let mesh;
let layer;
let disposed = false;

function cancelPaint() {
  samples.length = 0;
  strokeVersion++;
}

function clearModel() {
  cancelPaint();
  mesh?.removeFromParent();
  mesh?.dispose();
  mesh = undefined;
}

function resetView() {
  frameExampleModel(mesh, selectedModel(), camera, active.controls);
  active.requestFrame();
}

function draw(time = performance.now()) {
  const ready = active.canDraw(draw);
  if (ready) active.draw();
  shell.stats.update(time, ready);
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
  bindBrush(active.renderer.domElement, samples);
  await loadModel(Boolean(layer));
  return active.backend;
}

async function paint() {
  const version = strokeVersion;
  const ink = new Color(color.value);
  const size = radius.valueAsNumber;
  const amount = strength.valueAsNumber / 100;
  const hits = await active.splats.pickPoints({
    camera,
    points: samples.splice(0),
    filter: (node) => node === mesh,
  });
  if (version !== strokeVersion) return;
  for (const hit of hits) {
    if (hit) layer.stamp(hit.point, size, ink, amount);
  }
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
  scene.add(mesh);
  layer = layers.get(file);
  if (!layer) {
    layer = createPaintLayer(mesh, 0.4);
    layers.set(file, layer);
  }
  mesh.setShaderModifiers([layer.modifier]);
  if (keepView) active.controls.setCamera(camera);
  else resetView();
  await active.splats.update({ scene, camera });
  if (disposed) return;
  shell.showReady(file, mesh.numSplats);
  active.renderer.setAnimationLoop((time) => {
    active.controls.update(time);
    draw(time);
    if (samples.length) paint().catch(shell.showError);
  });
}

function showBrushValues() {
  document.querySelector("#radius-value").value = radius.value;
  document.querySelector("#strength-value").value = `${strength.value}%`;
}
radius.addEventListener("input", showBrushValues);
strength.addEventListener("input", showBrushValues);
showBrushValues();
document.querySelector("#clear-paint").addEventListener("click", () => {
  cancelPaint();
  layer.clear();
});
shell.resetViewButton.addEventListener("click", resetView);
shell.controlsReset.addEventListener("click", () => {
  for (const input of [color, radius, strength])
    input.value = input.defaultValue;
  showBrushValues();
  void selectBackend("webgpu");
});
window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  disposed = true;
  shell.stats.dispose();
  for (const paintLayer of layers.values()) paintLayer.dispose();
  clearModel();
  active?.dispose();
});

const backend = requestedBackend({ useExamplePreference: true });
selectBackend(backend === "webgl" ? "webgl-fallback" : backend).catch(
  shell.showError,
);
