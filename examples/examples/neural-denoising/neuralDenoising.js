import { NeuralDenoiseNode, SplatMesh } from "gaussian-splat-lite";
import { PerspectiveCamera, Scene } from "three";
import { screenUV, uniform } from "three/tsl";
import { RenderPipeline } from "three/webgpu";
import { createRenderer } from "../../shared/exampleRenderer.js";
import { mountExampleShell } from "../shared/exampleShell.js";
import { bindModelSelect } from "../shared/modelSelect.js";
import { frameExampleModel, placeExampleModel } from "../shared/models.js";

const SETTLE_FRAMES = 128;

const shell = mountExampleShell({
  title: "Neural Denoising for Stochastic Rendering",
  viewportLabel: "Stochastic rendering with and without neural denoising",
  info: "Stochastic rendering with and without neural denoising, shown side by side.",
});
const selectedModel = bindModelSelect(() => loadModel().catch(shell.showError));
const { viewport, toolbar, stats } = shell;
const comparison = document.querySelector(".comparison");
const slider = document.querySelector("#split");
const renderOnDemand = document.querySelector("#render-on-demand");
const mode = document.querySelector("#mode");
const modeValue = document.querySelector("#mode-value");
const stabilize = document.querySelector("#stabilize");
const msaa = document.querySelector("#msaa");

const scene = new Scene();
const camera = new PerspectiveCamera(45);
const split = uniform(0.5);
let active;
let model;
let pipeline;
let denoise;
let disposed = false;
let remainingFrames = 0;

function requestRender() {
  remainingFrames = SETTLE_FRAMES;
}

function updateSplit() {
  split.value = slider.valueAsNumber / 100;
  comparison.style.setProperty("--split", `${slider.value}%`);
  slider.setAttribute("aria-valuetext", `${slider.value}% without denoising`);
  active.requestFrame();
}

function resetView() {
  frameExampleModel(model, selectedModel(), camera, active.controls);
  denoise?.reset();
  requestRender();
}

function rebuildPipeline() {
  pipeline?.dispose();
  denoise?.dispose();
  const modeName = mode.checked ? "Quality" : "Performance";
  modeValue.value = modeName;
  denoise = new NeuralDenoiseNode(
    scene,
    camera,
    modeName.toLowerCase(),
    msaa.checked,
  );
  denoise.stabilize = stabilize.checked;
  const unfiltered = denoise.getSourceTextureNode();
  const output = screenUV.x.lessThan(split).select(unfiltered, denoise);
  pipeline = new RenderPipeline(active.renderer, output);
  requestRender();
}

function render(time) {
  if (document.hidden) return;
  active.controls.update(time);
  drawFrame(time);
}

function drawFrame(time = performance.now()) {
  if (disposed || document.hidden || comparison.hidden) return;
  if (
    !active.canDraw(drawFrame, !renderOnDemand.checked || remainingFrames > 0)
  ) {
    stats.update(time, false);
    return;
  }
  remainingFrames = Math.max(0, remainingFrames - 1);
  active.draw(pipeline);
  stats.update(time, true);
}

function showToggle(input) {
  document.querySelector(`output[for="${input.id}"]`).value = input.checked
    ? "On"
    : "Off";
}
slider.addEventListener("input", updateSplit);
renderOnDemand.addEventListener("change", () => showToggle(renderOnDemand));
mode.addEventListener("change", rebuildPipeline);
msaa.addEventListener("change", () => {
  showToggle(msaa);
  rebuildPipeline();
});
stabilize.addEventListener("change", () => {
  showToggle(stabilize);
  denoise.stabilize = stabilize.checked;
  denoise.reset();
  requestRender();
});
shell.resetViewButton.addEventListener("click", resetView);
shell.controlsReset.addEventListener("click", () => {
  renderOnDemand.checked = true;
  showToggle(renderOnDemand);
  mode.checked = false;
  stabilize.checked = true;
  msaa.checked = false;
  showToggle(stabilize);
  showToggle(msaa);
  slider.value = "50";
  updateSplit();
  rebuildPipeline();
});
window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  disposed = true;
  stats.dispose();
  pipeline?.dispose();
  denoise?.dispose();
  active?.dispose();
  model?.dispose();
});

async function start() {
  shell.showLoading(selectedModel());
  active = await createRenderer("webgpu", scene, camera, requestRender);
  if (disposed) return active.dispose();
  active.mount(viewport, toolbar);
  shell.bindCameraMode(active.controls);
  const gl = active.backend === "webgpu" ? null : active.renderer.getContext();
  if (gl && !gl.getExtension("EXT_color_buffer_float"))
    throw new Error(
      "Neural denoising requires EXT_color_buffer_float on WebGL2.",
    );
  if (gl && !gl.getExtension("OES_sample_variables")) {
    msaa.disabled = true;
    msaa.closest(".option-row").querySelector("p").textContent =
      "Unavailable on this WebGL2 device.";
  }
  active.splats.stochastic = true;
  await loadModel();
}

async function loadModel() {
  const file = selectedModel();
  shell.showLoading(file);
  comparison.hidden = true;
  model?.removeFromParent();
  model?.dispose();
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
  resetView();
  await active.splats.update({ scene, camera });
  if (disposed) return;
  rebuildPipeline();
  comparison.hidden = false;
  drawFrame();
  shell.showReady(file, model.numSplats);
  active.renderer.setAnimationLoop(render);
}

start().catch(shell.showError);
