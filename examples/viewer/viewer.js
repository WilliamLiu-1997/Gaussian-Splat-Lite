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
import { createRenderOptionsPanel } from "../shared/renderOptionsPanel.js";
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

async function createRendererState(backend, previous, onFailure = () => {}) {
  const state = await createRenderer(backend, scene, camera, requestRender, {
    alpha: true,
    requiredLimits: backend === "webgpu" ? await getStorageLimits() : undefined,
    onFirstFrameComplete: previous ? null : requestRender,
  });
  try {
    if (backend !== state.backend) {
      state.failureMessage =
        "Native WebGPU was not initialized. Check browser support to use WebGPU.";
      onFailure(state.failureMessage);
    }
    state.renderer.setClearColor(0x000000, 0);
    if (previous) {
      for (const group of renderOptionGroups) {
        for (const option of group.options) {
          if (!renderOptionActions[option.property]) {
            state.splats[option.property] = previous.splats[option.property];
          }
        }
      }
    }
    if (denoiseEnabled && state.splats.stochastic) {
      state.denoiser = createViewerDenoise(state.renderer, scene, camera, {
        mode: denoiserMode,
        msaa,
      });
    }
    state.drawPendingFrame = () => {
      if (rendererState === state && !state.disposed) {
        drawFrame(performance.now());
      }
    };
    return state;
  } catch (error) {
    await disposeRendererState(state);
    throw error;
  }
}

function disposeRendererState(state) {
  if (!state || state.disposed) return;
  state.disposed = true;
  state.denoiser?.dispose();
  state.halfFloat?.dispose();
  return state.dispose();
}

function mountRendererState(state, attachInspector = true) {
  state.mount(viewport, attachInspector ? toolbar : null);
  state.renderer.domElement.setAttribute("aria-label", "3D viewer");
  bindCameraMode(state.controls);
  // The working color space follows the renderer that was just mounted.
  referenceHelpers.syncColors();
  referenceHelpers.setBackend(state.renderer.isWebGPURenderer === true);
  // Finalize the drawing buffer after the canvas is mounted.
  resizeRenderer();
}

let rendererState;
let modelInteraction = null;
// resizeRenderer() reads it while mounting the first renderer.
let activeStream = null;
let renderOnDemand = true;
let halfFloatBlending = true;
let denoiseEnabled = true;
let denoiserMode = "performance";
let msaa = false;
rendererState = await createRendererState("webgpu");
mountRendererState(rendererState);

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

function drawFrame(time) {
  const { denoiser, renderer, splats } = rendererState;
  // Replay a blocked draw without waiting for another animation tick.
  if (
    !rendererState.canDraw(
      rendererState.drawPendingFrame,
      !renderOnDemand || denoiser?.needsRender,
    )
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
      activeStream.setSourceSettings(id, { environment: value });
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
    if (isChunkStream(activeStream)) activeStream.lodBehindPenalty = value;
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

let rendererSwitchToken = 0;
let rendererSwitchTask = Promise.resolve();
let retiringRendererState = null;
let viewerDisposed = false;

function syncRendererOption(backend, disabled = false) {
  optionsPanel.setValue("rendererBackend", backend);
  optionsPanel.setDisabled("rendererBackend", disabled);
}

function switchRendererBackend(backend) {
  const switchToken = ++rendererSwitchToken;
  // Reset can request another backend while the selector is disabled.
  rendererSwitchTask = rendererSwitchTask
    .then(() => performRendererSwitch(backend, switchToken))
    .catch((error) => console.error("Renderer switch failed", error));
  return rendererSwitchTask;
}

function detachRendererState(state) {
  state.renderer.setAnimationLoop(null);
  state.controls.enabled = false;
  state.controls.removeEventListener("update", requestRender);
  state.splats.removeFromParent();
}

function activateRendererState(state, attachInspector = true) {
  state.controls.minDistance = rendererState.controls.minDistance;
  state.controls.flySpeedMultiplier = rendererState.controls.flySpeedMultiplier;
  rendererState = state;
  mountRendererState(state, attachInspector);
}

async function performRendererSwitch(backend, switchToken) {
  if (viewerDisposed || switchToken !== rendererSwitchToken) return;
  if (backend === rendererState.backend) {
    syncRendererOption(backend);
    return;
  }

  syncRendererOption(backend, true);
  modelInteraction?.clear();
  const previous = rendererState;
  const previousCanvas = previous.renderer.domElement;
  const previousOpacity = previousCanvas.style.opacity;
  const previousControlsEnabled = previous.controls.enabled;
  let next;
  let activated = false;
  let committed = false;
  let webGPUFailureMessage;
  try {
    next = await createRendererState(backend, previous, (message) => {
      webGPUFailureMessage = message;
      if (switchToken === rendererSwitchToken) ui.showToast(message);
    });
    checkRendererSwitch(switchToken);
    // Prepare the replacement in the DOM while the old canvas stays visible.
    const canvas = next.renderer.domElement;
    canvas.style.opacity = "0";
    canvas.style.pointerEvents = "none";
    viewport.append(canvas);
    await waitForCanvasPaint(switchToken);

    retiringRendererState = previous;
    activated = true;
    detachRendererState(previous);
    // Attach the replacement Inspector after disposing the old console hook.
    activateRendererState(next, false);
    await next.splats.update({ scene, camera });
    checkRendererSwitch(switchToken);
    canvas.style.removeProperty("opacity");
    await waitForCanvasPaint(switchToken);

    previousCanvas.style.opacity = "0";
    requestRender();
    renderFrame(performance.now());
    while (!next.frameGate.isReady()) {
      await waitForCanvasPaint(switchToken);
    }
    await waitForCanvasPaint(switchToken);

    canvas.style.removeProperty("pointer-events");
    next.controls.enabled = previousControlsEnabled;
    await next.renderer.setAnimationLoop(renderFrame);
    checkRendererSwitch(switchToken);
    committed = true;
    if (next.failureMessage) {
      ui.showToast(`${next.failureMessage} Using WebGL2.`);
    }
    await disposeRendererState(previous);
    if (!viewerDisposed) next.attachInspector(toolbar);
  } catch (error) {
    if (committed) {
      console.error("Renderer cleanup or Inspector setup failed", error);
      return;
    }
    if (!viewerDisposed && activated) {
      previousCanvas.style.opacity = previousOpacity;
      detachRendererState(next);
      disposeRendererState(next);
      activateRendererState(previous);
      previous.controls.enabled = previousControlsEnabled;
      previous.renderer.setAnimationLoop(renderFrame);
      requestRender();
    }
    if (viewerDisposed || switchToken !== rendererSwitchToken) return;
    const detail = error instanceof Error ? error.message : String(error);
    console.error("Could not switch renderer", error);
    const message = `Could not switch renderer: ${detail}`;
    ui.showToast(
      webGPUFailureMessage ? `${webGPUFailureMessage}\n${message}` : message,
    );
  } finally {
    if (!committed) disposeRendererState(next);
    if (retiringRendererState === previous) retiringRendererState = null;
    if (!viewerDisposed && switchToken === rendererSwitchToken) {
      syncRendererOption(rendererState.backend);
    }
  }
}

function checkRendererSwitch(switchToken) {
  if (viewerDisposed || switchToken !== rendererSwitchToken) {
    throw new DOMException("Renderer switch cancelled", "AbortError");
  }
}

async function waitForCanvasPaint(switchToken) {
  checkRendererSwitch(switchToken);
  await new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });
  checkRendererSwitch(switchToken);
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
let activeRadSource = null;
let radReloadQueued = false;
let modelUpAxis = "auto";
let disposeActiveSource = null;
let cancelActiveLoad = null;
export let activeLoad = 0;
const remoteRequestByButton = new WeakMap();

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
syncRendererOption(rendererState.backend);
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
  optionsPanel.setHidden("lodBehindPenalty", !isChunk);
  optionsPanel.setHidden(
    "lodBaseDistance",
    !isChunk || activeStream.splatBudgetMode !== "limit",
  );
}

function reloadRadStream() {
  if (radReloadQueued || !activeRadSource) return;
  radReloadQueued = true;
  // Reset emits both budgets together; reload once with their final values.
  queueMicrotask(() => {
    radReloadQueued = false;
    if (!activeRadSource || viewerDisposed) return;
    if (
      activeStream.maxResidentCpuBytes ===
        optionsPanel.getValue("maxResidentCpuBytes") &&
      activeStream.maxResidentGpuBytes ===
        optionsPanel.getValue("maxResidentGpuBytes")
    )
      return;
    const { file, ...source } = activeRadSource;
    void loadFile(file, { ...source, preserveView: true });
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
  disposeActiveSource?.();
  disposeActiveSource = null;
  activeSplat = null;
  activeStream = null;
  activeRadSource = null;
  syncModelOptions();
  ui.clearModelInfo();
  requestRender();
}

export function cancelLoading() {
  activeLoad += 1;
  cancelActiveLoad?.();
  cancelActiveLoad = null;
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
  const sourceBounds = streamed
    ? activeStream.getBoundingBox()
    : splat.getBoundingBox();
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
    splatBudget: optionsPanel.getValue("splatBudget"),
    onChange: requestRender,
    onError: (error, chunkUrl) => {
      // A RAD file without LOD falls back to ordinary loading below.
      if (error?.name === "RadLodRequiredError") return;
      console.error("Streaming chunk failed", chunkUrl, error);
      if (loadId !== activeLoad) return;
      const detail = error instanceof Error ? error.message : String(error);
      ui.showToast(`Streaming load failed: ${detail}`);
    },
  };
  if (fileType === SplatFileType.RAD) {
    model.stream = new RadStreamScheduler({
      ...streamOptions,
      maxResidentCpuBytes: optionsPanel.getValue("maxResidentCpuBytes"),
      maxResidentGpuBytes: optionsPanel.getValue("maxResidentGpuBytes"),
    });
    model.stream.setCamera(camera);
    try {
      await model.stream.addSource({ ...source, manager });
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
      lodBehindPenalty: optionsPanel.getValue("lodBehindPenalty"),
    });
    model.stream.setCamera(camera);
    model.splat = model.stream.group;
    await model.stream.addSource({
      url,
      manager,
      environment: optionsPanel.getValue("environment"),
    });
    const manifest = await new THREE.FileLoader(manager)
      .setResponseType("json")
      .loadAsync(url);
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

export async function loadFile(
  file,
  { url, button, resolveFile, manager, dispose, preserveView = false } = {},
) {
  const loadId = ++activeLoad;
  cancelActiveLoad?.();
  clearActiveModel();

  // Keep ownership available to cancellation while initialization is pending.
  const model = { splat: null, stream: null };
  const disposeModel = () => {
    if (model.splat && activeSplat === model.splat) clearActiveModel();
    else if (model.stream) model.stream.dispose();
    else model.splat?.dispose();
    dispose?.();
  };
  cancelActiveLoad = disposeModel;
  if (button) {
    remoteRequestByButton.set(button, loadId);
    button.disabled = true;
  }
  ui.showLoading(file);
  ui.setStatus(`Loading ${file.name}`);

  try {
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
    if (activeStream instanceof RadStreamScheduler)
      activeRadSource = { file, url, resolveFile };
    syncStreamResolution();
    disposeActiveSource = dispose;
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

    ui.clearLoading();
    ui.setStatus(`Could not load ${file.name}`);
    const detail = error instanceof Error ? error.message : String(error);
    console.error(`Failed to load ${file.name}`, error);
    ui.showToast(`Could not load ${file.name}: ${detail}`);
  } finally {
    if (cancelActiveLoad === disposeModel) cancelActiveLoad = null;
    if (button && remoteRequestByButton.get(button) === loadId) {
      remoteRequestByButton.delete(button);
      button.disabled = false;
    }
  }
}

function resizeRenderer() {
  rendererState.resize(viewport);
  rendererState.denoiser?.setSize(viewport.clientWidth, viewport.clientHeight);
  syncStreamResolution();
}

// RAD detail follows the canvas size in CSS pixels. Resizes and renderer
// backend switches both pass through resizeRenderer().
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
  // Apply material defaults before the asynchronous backend switch copies them.
  optionsPanel.reset({ last: ["rendererBackend"] });
});

window.addEventListener("resize", resizeRenderer);
window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  viewerDisposed = true;
  rendererSwitchToken += 1;
  cancelLoading();
  clearActiveModel();
  referenceHelpers.dispose();
  disposeRendererState(rendererState);
  disposeRendererState(retiringRendererState);
  ui.dispose();
});

resizeRenderer();
if (rendererState.failureMessage) {
  ui.showToast(`${rendererState.failureMessage} Using WebGL2.`);
}
rendererState.renderer.setAnimationLoop(renderFrame);
