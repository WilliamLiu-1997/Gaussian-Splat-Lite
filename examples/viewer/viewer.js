import {
  Lcc2StreamScheduler,
  RadStreamScheduler,
  SogStreamScheduler,
  SplatFileType,
  SplatMesh,
} from "gaussian-splat-lite";
import * as THREE from "three";
import { createCameraModeSelector } from "../shared/cameraMode.js";
import { createRenderer, getStorageLimits } from "../shared/exampleRenderer.js";
import { flySpeedForRadius } from "../shared/frameBounds.js";
import { requestedBackend } from "../shared/rendererBackend.js";
import { createRenderOptionsPanel } from "../shared/renderOptionsPanel.js";
import { switchViewerRenderer } from "../shared/viewerBackend.js";
import { createViewerDenoise } from "../shared/viewerDenoise.js";
import { createViewerHalfFloat } from "../shared/viewerHalfFloat.js";
import { getModelRotationX } from "./modelOrientation.js";
import { detectFileType, fileTypeFor } from "./modelSource.js";
import { createReferenceHelpers } from "./referenceHelpers.js";
import { renderOptionGroups } from "./renderOptions.js";
import { createSplatInspection } from "./splatInspection.js";
import { getLcc2FrameBounds, getSogFrameBounds } from "./streamFrameBounds.js";
import { createViewerUI } from "./viewerUI.js";

const viewport = document.querySelector("#viewport");
const toolbar = document.querySelector(".toolbar-actions");
const referenceToggle = document.querySelector("#reference-toggle");
const renderOptionsContent = document.querySelector("#render-options-content");
const renderOptionsReset = document.querySelector("#render-options-reset");
const bindCameraMode = createCameraModeSelector(
  document.querySelector("#model-controls"),
);
const sourceUpAxis = document.querySelector("#source-up-axis");

export const ui = createViewerUI({
  onCancelLoad: cancelLoading,
  onResetView: () => {
    if (activeSplat) frameSplat(activeSplat);
  },
});

const scene = new THREE.Scene();

const referenceHelpers = createReferenceHelpers();
scene.add(referenceHelpers.group);

const camera = new THREE.PerspectiveCamera(45, 1, 0.001, 10000);
camera.position.set(0, 0, 3);

THREE.ColorManagement.workingColorSpace = THREE.SRGBColorSpace;

let modelInteraction = null;
let activeStream = null;
let renderOnDemand = true;
let halfFloatBlending = true;
let denoiseEnabled = true;
let denoiserMode = "performance";
let msaa = false;
const backend = requestedBackend();
let rendererState = null;

async function createRendererState(backend) {
  const state = await createRenderer(backend, scene, camera, requestRender, {
    alpha: true,
    requiredLimits: backend === "webgpu" ? await getStorageLimits() : undefined,
    onResize() {
      state.denoiser?.setSize();
      syncStreamResolution();
    },
  });
  state.renderer.setClearColor(0x000000, 0);
  return state;
}

function activateRenderer(state, attachInspector = true) {
  rendererState = state;
  state.mount(viewport, attachInspector ? toolbar : null);
  state.renderer.domElement.setAttribute("aria-label", "3D viewer");
  bindCameraMode(state.controls);
  // The working color space follows the renderer that was just mounted.
  referenceHelpers.syncColors();
  referenceHelpers.setBackend(state.renderer.isWebGPURenderer === true);
}

activateRenderer(await createRendererState(backend));

function requestRender() {
  rendererState?.requestFrame();
  rendererState?.denoiser?.invalidate();
  modelInteraction?.invalidate();
}

function renderFrame(time) {
  // Keep camera and LOD updates running while the GPU is busy.
  rendererState.controls.update(time);
  activeStream?.update();
  drawFrame(time);
  modelInteraction?.update(time);
}

function drawFrame(time = performance.now()) {
  const { denoiser, renderer, splats } = rendererState;
  // Replay a blocked draw without waiting for another animation tick.
  if (
    !rendererState.canDraw(drawFrame, !renderOnDemand || denoiser?.needsRender)
  ) {
    ui.updateStats(time, false, activeStream);
    return;
  }

  if (!denoiser && halfFloatBlending) {
    // Each renderer builds its buffer on its first draw without denoising.
    rendererState.halfFloat ??= createViewerHalfFloat(renderer, scene, camera);
  }
  rendererState.draw(denoiser ?? rendererState.halfFloat);
  // WebGL backends draw stochastically until the sorted order is ready.
  if (denoiser && !splats.stochastic && !splats.stochasticActive) {
    denoiser.dispose();
    rendererState.denoiser = null;
    // Redraw the sorted image without denoising history.
    requestRender();
  }
  ui.updateStats(time, true, activeStream);
}

const renderOptionActions = {
  splatData: setSplatDataEnabled,
  rendererBackend: (backend) => {
    void switchRendererBackend(backend);
  },
  renderOnDemand: (value) => {
    renderOnDemand = value;
  },
  halfFloatBlending: (value) => {
    halfFloatBlending = value;
    if (!value) {
      rendererState.halfFloat?.dispose();
      rendererState.halfFloat = null;
    }
  },
  splatBudget: (value) => {
    if (activeStream) activeStream.splatBudget = value;
  },
  maxResidentCpuBytes: reloadRadStream,
  maxResidentGpuBytes: reloadRadStream,
  environment: (value) => {
    if (!isChunkStream(activeStream)) return;
    for (const id of activeStream.sourceIds) {
      activeStream.getSource(id).setEnvironment(value);
    }
  },
  splatBudgetMode: (value) => {
    if (isChunkStream(activeStream)) activeStream.splatBudgetMode = value;
    syncModelOptions();
  },
  lodBaseDistance: (value) => {
    if (isChunkStream(activeStream)) activeStream.lodBaseDistance = value;
  },
  lodMultiplier: (value) => {
    if (isChunkStream(activeStream)) activeStream.lodMultiplier = value;
  },
  lodBehindPenalty: (value) => {
    if (activeStream) activeStream.lodBehindPenalty = value;
  },
  denoiseEnabled: (value) => {
    denoiseEnabled = value;
    replaceDenoiser();
  },
  denoiserQuality: (value) => {
    denoiserMode = value ? "quality" : "performance";
    replaceDenoiser();
  },
  msaa: (value) => {
    msaa = value;
    replaceDenoiser();
  },
};

// Apply denoising settings, starting any new filter without history.
function replaceDenoiser() {
  const { denoiser, renderer, splats } = rendererState;
  if (!denoiser && !splats.stochastic) return;
  denoiser?.dispose();
  rendererState.denoiser = denoiseEnabled
    ? createViewerDenoise(renderer, scene, camera, {
        mode: denoiserMode,
        msaa,
      })
    : null;
}

let viewerDisposed = false;
let rendererChange = null;

async function switchRendererBackend(backend) {
  rendererChange = switchViewerRenderer(backend, {
    previous: rendererState,
    toolbar,
    create: createRendererState,
    activate: activateRenderer,
    clearModel: clearActiveModel,
    async reload() {
      // A dropped folder or ZIP may still be resolving the next source.
      while (selection) await selection.done;
      if (selectedSource && !cancelActiveLoad)
        void loadModel(selectedSource, true);
    },
    isDisposed: () => viewerDisposed,
    optionsPanel,
    reset: renderOptionsReset,
    renderOptionGroups,
    renderOptionActions,
    replaceDenoiser,
    renderFrame,
    ui,
  });
  await rendererChange;
  rendererChange = null;
}

function applyRenderOption(property, value) {
  const apply = renderOptionActions[property];
  if (apply) {
    apply(value);
  } else {
    const { splats, denoiser } = rendererState;
    splats[property] = value;
    // Turning stochastic off keeps denoising until drawFrame sees it inactive.
    if (property === "stochastic" && value && !denoiser) {
      replaceDenoiser();
    }
    splats.setDirty();
  }
  requestRender();
}

const frameSize = new THREE.Vector3();
const frameCenter = new THREE.Vector3();
let activeSplat = null;
let selectedSource = null;
let selection = null;
let radReloadQueued = false;
let modelUpAxis = "auto";
let cancelActiveLoad = null;
let activeLoad = 0;

const optionsPanel = createRenderOptionsPanel({
  container: renderOptionsContent,
  groups: renderOptionGroups,
  onChange: applyRenderOption,
  syncDependencies(getValue, setHidden) {
    const nativeWebGPU = getValue("rendererBackend") === "webgpu";
    const stochastic = getValue("stochastic");
    const denoise = stochastic && getValue("denoiseEnabled");
    setHidden("minSortIntervalMs", nativeWebGPU);
    setHidden("denoiseEnabled", !stochastic);
    setHidden("denoiserQuality", !denoise);
    setHidden("msaa", !denoise);
  },
});
for (const [control, property] of [
  ["stochastic-control", "stochastic"],
  ["splat-data-control", "splatData"],
]) {
  document
    .getElementById(control)
    .append(
      document
        .getElementById(`render-option-${property}`)
        .closest(".option-row"),
    );
}
syncModelOptions();
optionsPanel.setValue("rendererBackend", rendererState.backend);
// Apply denoising settings before enabling a saved Performance preference.
optionsPanel.reset({
  skip: ["rendererBackend"],
  last: ["stochastic"],
  restoreSaved: true,
});

function isChunkStream(stream) {
  return (
    stream instanceof SogStreamScheduler ||
    stream instanceof Lcc2StreamScheduler
  );
}

function syncModelOptions() {
  const isRad = activeStream instanceof RadStreamScheduler;
  const isChunk = isChunkStream(activeStream);
  optionsPanel.setHidden("splatBudget", !activeStream);
  optionsPanel.setHidden("maxResidentCpuBytes", !isRad);
  optionsPanel.setHidden("maxResidentGpuBytes", !isRad);
  optionsPanel.setHidden("splatBudgetMode", !isChunk);
  optionsPanel.setHidden("environment", !isChunk);
  optionsPanel.setHidden("lodMultiplier", !isChunk);
  optionsPanel.setHidden("lodBehindPenalty", !activeStream);
  optionsPanel.setHidden(
    "lodBaseDistance",
    !isChunk || activeStream.splatBudgetMode !== "limit",
  );
}

function reloadRadStream() {
  if (radReloadQueued || !(activeStream instanceof RadStreamScheduler)) return;
  radReloadQueued = true;
  // Reset emits both budgets together; reload once with their final values.
  queueMicrotask(() => {
    radReloadQueued = false;
    if (!(activeStream instanceof RadStreamScheduler) || viewerDisposed) return;
    // Switching renderers already reloads the source with the new budgets.
    if (optionsPanel.getValue("rendererBackend") !== rendererState.backend)
      return;
    if (
      activeStream.maxResidentCpuBytes ===
        optionsPanel.getValue("maxResidentCpuBytes") &&
      activeStream.maxResidentGpuBytes ===
        optionsPanel.getValue("maxResidentGpuBytes")
    )
      return;
    void loadModel(selectedSource, true);
  });
}

function setSplatDataEnabled(enabled) {
  if (!enabled) {
    modelInteraction?.dispose();
    modelInteraction = null;
  } else if (activeSplat) {
    modelInteraction ??= createSplatInspection({
      model: activeSplat,
      viewport,
      camera,
    });
  }
}

function clearActiveModel() {
  setSplatDataEnabled(false);
  rendererState.denoiser?.reset();
  if (activeSplat) scene.remove(activeSplat);
  if (activeStream) activeStream.dispose();
  else activeSplat?.dispose();
  activeSplat = null;
  activeStream = null;
  syncModelOptions();
  ui.clearModelInfo();
  requestRender();
}

function releaseSource() {
  selectedSource?.dispose?.();
  selectedSource = null;
}

export function beginSelection() {
  cancelLoading();
  const request = {};
  request.done = new Promise((resolve) => {
    request.finish = resolve;
  });
  selection = request;
  return () => selection === request;
}

function finishSelection() {
  selection?.finish();
  selection = null;
}

export function cancelLoading() {
  finishSelection();
  activeLoad += 1;
  if (!cancelActiveLoad) return;
  cancelActiveLoad();
  cancelActiveLoad = null;
  releaseSource();
}

function applyModelOrientation(splat) {
  rendererState.denoiser?.reset();
  // Transform the stream group so rendering and LOD culling share the same
  // rotation; the decoded splats and index bounds remain in source space.
  const { defaultUpAxis } = splat.userData;
  splat.rotation.set(getModelRotationX(modelUpAxis, defaultUpAxis), 0, 0);
  splat.updateMatrixWorld(true);
}

function frameSplat(splat) {
  const { controls, denoiser } = rendererState;
  denoiser?.reset();
  const streamed = activeStream?.group === splat;
  const sourceBounds = streamed ? new THREE.Box3() : splat.getBoundingBox();
  if (streamed) {
    for (const id of activeStream.sourceIds)
      sourceBounds.union(activeStream.getSource(id).getBoundingBox());
  }
  splat.updateWorldMatrix(true, false);
  const bounds = splat.userData.frameBounds?.clone() ?? sourceBounds.clone();
  bounds.applyMatrix4(splat.matrixWorld);
  sourceBounds.applyMatrix4(splat.matrixWorld);
  bounds.getSize(frameSize);
  if (streamed && !bounds.isEmpty()) bounds.getCenter(frameCenter);
  else frameCenter.set(0, 0, 0);
  const referenceSize =
    Math.max(frameSize.x, frameSize.y, frameSize.z, 0.01) * 1.5;
  referenceHelpers.setFrame(frameCenter, referenceSize);
  const radius = Math.max(frameSize.length() * 0.5, 0.01);
  const defaultCameraDistance = 10;
  const verticalHalfFov =
    THREE.MathUtils.degToRad(camera.getEffectiveFOV()) / 2;
  const horizontalHalfFov = Math.atan(
    Math.tan(verticalHalfFov) * camera.aspect,
  );
  const distance = streamed
    ? (radius * 1.15) / Math.sin(Math.min(verticalHalfFov, horizontalHalfFov))
    : Math.min(defaultCameraDistance, radius);

  camera.near = Math.min(radius * 0.001, 0.1);
  camera.far =
    Math.max(radius, sourceBounds.getSize(new THREE.Vector3()).length()) * 100;
  camera.updateProjectionMatrix();
  camera.position
    .set(0, 5, 5 * Math.sqrt(3))
    .setLength(distance)
    .add(frameCenter);
  camera.lookAt(frameCenter);
  camera.updateMatrixWorld(true);
  controls.minDistance = Math.min(1, radius * 0.01);
  controls.flySpeedMultiplier = flySpeedForRadius(radius);
  controls.setCamera(camera);
}

async function initializeModel(
  model,
  file,
  { url, resolveFile, manager },
  loadId,
) {
  const fileType = await detectFileType(file, url);
  if (loadId !== activeLoad) return;
  const sogStream = url && file.name.toLowerCase() === "lod-meta.json";
  const lcc2Stream = url && file.name.toLowerCase().endsWith(".lcc2");
  if (!fileType && !sogStream && !lcc2Stream && !url)
    throw new Error(
      "Choose a .ply, .spz, .sog, .rad, .lcc2, or SOG metadata file.",
    );

  const source = {
    url,
    file: url === undefined ? file : undefined,
    resolveFile,
  };
  const streamOptions = {
    splatBudget: optionsPanel.getOptionValue("splatBudget"),
    lodBehindPenalty: optionsPanel.getValue("lodBehindPenalty"),
    onChange: requestRender,
    onError: (error, chunkUrl) => {
      // A RAD file without LOD falls back to ordinary loading below.
      if (error?.name === "RadLodRequiredError") return;
      // A cancelled file selection can leave the previous stream on screen.
      if (
        !model.stream ||
        (loadId !== activeLoad && model.stream !== activeStream)
      )
        return;
      console.error("Streaming chunk failed", chunkUrl, error);
      const detail = error instanceof Error ? error.message : String(error);
      ui.showToast(`Streaming load failed: ${detail}`);
    },
  };
  if (fileType === SplatFileType.RAD) {
    model.stream = new RadStreamScheduler({
      ...streamOptions,
      maxResidentCpuBytes: optionsPanel.getOptionValue("maxResidentCpuBytes"),
      maxResidentGpuBytes: optionsPanel.getOptionValue("maxResidentGpuBytes"),
    });
    optionsPanel.initializeDefaults(model.stream);
    model.stream.setCamera(camera);
    try {
      const id = model.stream.addSource({ ...source, manager });
      await model.stream.getSource(id).initialized;
      model.splat = model.stream.group;
      return;
    } catch (error) {
      model.stream.dispose();
      model.stream = null;
      if (loadId !== activeLoad) return;
      if (error.name !== "RadLodRequiredError") throw error;
    }
  }

  if (sogStream || lcc2Stream) {
    const Scheduler = lcc2Stream ? Lcc2StreamScheduler : SogStreamScheduler;
    model.stream = new Scheduler({
      ...streamOptions,
      splatBudgetMode: optionsPanel.getValue("splatBudgetMode"),
      lodBaseDistance: optionsPanel.getValue("lodBaseDistance"),
      lodMultiplier: optionsPanel.getValue("lodMultiplier"),
    });
    optionsPanel.initializeDefaults(model.stream);
    model.stream.setCamera(camera);
    model.splat = model.stream.group;
    const id = model.stream.addSource({
      url,
      manager,
      environment: optionsPanel.getValue("environment"),
    });
    await model.stream.getSource(id).initialized;
    if (loadId !== activeLoad) return;
    model.manifestLoader = new THREE.FileLoader(manager).setResponseType(
      "json",
    );
    const manifest = await model.manifestLoader.loadAsync(url);
    model.manifestLoader = null;
    const frameBounds = lcc2Stream
      ? getLcc2FrameBounds(manifest.root)
      : getSogFrameBounds(manifest.tree);
    if (!frameBounds.isEmpty()) model.splat.userData.frameBounds = frameBounds;
  } else {
    model.splat = new SplatMesh({
      ...source,
      fileName: file.name,
      fileType,
      onProgress: (event) => {
        if (loadId !== activeLoad) return;
        ui.showLoading(
          file,
          event.loaded,
          event.stage === "download" ? event.total || file.size : event.total,
          event.stage,
        );
      },
    });
    await model.splat.initialized;
  }
}

export function loadFile(file, source = {}) {
  finishSelection();
  const previous = selectedSource;
  selectedSource = { ...source, file };
  const loading = loadModel(selectedSource);
  previous?.dispose?.();
  return loading;
}

async function loadModel(
  { file, url, resolveFile, manager },
  preserveView = false,
) {
  const loadId = ++activeLoad;
  cancelActiveLoad?.();
  clearActiveModel();

  // Keep ownership available to cancellation while initialization is pending.
  const model = { splat: null, stream: null, manifestLoader: null };
  const disposeModel = () => {
    model.manifestLoader?.abort();
    if (model.splat && activeSplat === model.splat) clearActiveModel();
    else if (model.stream) model.stream.dispose();
    else model.splat?.dispose();
  };
  cancelActiveLoad = disposeModel;
  ui.showLoading(file);
  ui.setStatus(`Loading ${file.name}`);

  try {
    // Mount the incoming renderer before initializing a new or reloaded model.
    if (rendererChange) {
      await rendererChange;
      if (loadId !== activeLoad) return;
    }
    await initializeModel(model, file, { url, resolveFile, manager }, loadId);

    if (loadId !== activeLoad) {
      disposeModel();
      return;
    }

    model.splat.userData.defaultUpAxis =
      model.stream instanceof Lcc2StreamScheduler
        ? "z-up"
        : fileTypeFor(file) === SplatFileType.SPZ
          ? "y-up"
          : "y-down";
    applyModelOrientation(model.splat);
    activeSplat = model.splat;
    activeStream = model.stream;
    syncStreamResolution();
    scene.add(activeSplat);
    setSplatDataEnabled(optionsPanel.getValue("splatData"));
    syncModelOptions();
    requestRender();
    const radStream = model.stream instanceof RadStreamScheduler;
    // SOG has index bounds; RAD needs its first page before framing the scene.
    if (!radStream && !preserveView) frameSplat(activeSplat);
    if (model.stream) {
      await model.stream.firstRenderable;
      if (loadId !== activeLoad) {
        disposeModel();
        return;
      }
      if (radStream && !preserveView) frameSplat(activeSplat);
    }
    ui.showModelInfo(file, {
      numSplats: activeSplat.numSplats,
      streamed: Boolean(activeStream),
    });
    ui.clearLoading();
    requestRender();
  } catch (error) {
    disposeModel();
    if (loadId !== activeLoad) return;

    releaseSource();
    ui.clearLoading();
    ui.setStatus(`Could not load ${file.name}`);
    const detail = error instanceof Error ? error.message : String(error);
    console.error(`Failed to load ${file.name}`, error);
    ui.showToast(`Could not load ${file.name}: ${detail}`);
  } finally {
    if (cancelActiveLoad === disposeModel) cancelActiveLoad = null;
  }
}

// RAD detail follows the canvas size in CSS pixels.
function syncStreamResolution() {
  if (activeStream instanceof RadStreamScheduler)
    activeStream.setResolutionFromRenderer(camera, rendererState.renderer);
}

referenceToggle.addEventListener("click", () => {
  const visible = !referenceHelpers.visible;
  referenceHelpers.setVisible(visible);
  referenceToggle.setAttribute("aria-pressed", String(visible));
  referenceToggle.title = visible ? "Hide grid and axes" : "Show grid and axes";
  requestRender();
});

sourceUpAxis.addEventListener("change", (event) => {
  modelUpAxis = event.target.value;
  if (!activeSplat) return;
  applyModelOrientation(activeSplat);
  requestRender();
});

renderOptionsReset.addEventListener("click", () => {
  optionsPanel.reset({ last: ["rendererBackend"] });
});

window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  viewerDisposed = true;
  cancelLoading();
  clearActiveModel();
  releaseSource();
  referenceHelpers.dispose();
  rendererState.dispose();
  ui.dispose();
});

if (rendererState.backend !== backend) {
  ui.showToast("WebGPU is unavailable. Using the WebGL2 fallback.");
}
rendererState.renderer.setAnimationLoop(renderFrame);
