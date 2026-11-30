import { SplatMesh } from "gaussian-splat-lite";
import * as THREE from "three";
import { createExampleCameraModeSelector } from "../../shared/cameraMode.js";
import {
  createRenderer,
  getStorageLimits,
} from "../../shared/exampleRenderer.js";
import { frameBounds } from "../../shared/frameBounds.js";
import { junkShop as file } from "../../shared/models.js";
import { createViewerDenoise } from "../../shared/viewerDenoise.js";
import { createViewerHalfFloat } from "../../shared/viewerHalfFloat.js";
import { createExampleUI } from "./exampleUI.js";
import { renderOptionGroups } from "./renderOptions.js";
import { createRenderOptionsPanel } from "./renderOptionsPanel.js";

const viewport = document.querySelector("#viewport");
const toolbar = document.querySelector(".toolbar-actions");
const renderOptionsContent = document.querySelector("#render-options-content");
const renderOptionsReset = document.querySelector("#render-options-reset");

const bindCameraMode = createExampleCameraModeSelector(
  document.querySelector(".toolbar"),
);

const ui = createExampleUI({
  onResetView: () => {
    if (activeSplat) frameSplat(activeSplat);
  },
});

const scene = new THREE.Scene();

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
    if (previous) {
      state.controls.minDistance = previous.controls.minDistance;
      state.controls.flySpeedMultiplier = previous.controls.flySpeedMultiplier;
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

let rendererState;
let renderOnDemand = true;
let halfFloatBlending = true;
let denoiseEnabled = true;
let denoiserMode = "performance";
let msaa = false;
activateRendererState(await createRendererState("webgpu"));

function requestRender() {
  rendererState?.requestFrame();
  rendererState?.denoiser?.invalidate();
}

function renderFrame(time) {
  // Keep camera and LOD updates running while the GPU is busy.
  rendererState.controls.update(time);
  drawFrame(time);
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
    ui.updateStats(time, false);
    return;
  }

  if (!denoiser && halfFloatBlending) {
    rendererState.halfFloat ??= createViewerHalfFloat(renderer, scene, camera);
  }
  rendererState.draw(denoiser ?? rendererState.halfFloat);
  // WebGL backends draw stochastically until the sorted order is ready.
  if (denoiser && !splats.stochastic && !splats.stochasticActive) {
    denoiser.dispose();
    rendererState.denoiser = null;
    requestRender();
  }
  ui.updateStats(time, true);
}

const renderOptionActions = {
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
  rendererState = state;
  state.mount(viewport, attachInspector ? toolbar : null);
  bindCameraMode(state.controls);
  resizeRenderer();
}

async function performRendererSwitch(backend, switchToken) {
  if (viewerDisposed || switchToken !== rendererSwitchToken) return;
  if (backend === rendererState.backend) {
    syncRendererOption(backend);
    return;
  }

  syncRendererOption(backend, true);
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

let activeSplat = null;
let pendingSplat = null;
let loadId = 0;

const optionsPanel = createRenderOptionsPanel({
  container: renderOptionsContent,
  groups: renderOptionGroups,
  onChange: applyRenderOption,
});
syncRendererOption(rendererState.backend);
// Keep the initialized backend, including any automatic WebGL fallback.
optionsPanel.reset({ skip: ["rendererBackend"] });

function clearModel() {
  activeSplat?.removeFromParent();
  activeSplat?.dispose();
  activeSplat = null;
  rendererState.denoiser?.reset();
  ui.clearModelInfo();
  requestRender();
}

function cancelLoading() {
  loadId++;
  pendingSplat?.dispose();
  pendingSplat = null;
}

function frameSplat(splat) {
  rendererState.denoiser?.reset();
  const bounds = splat.getBoundingBox().applyMatrix4(splat.matrixWorld);
  frameBounds(bounds, camera, rendererState.controls, {
    elevation: 20,
    maxDistance: 10,
  });
}

async function loadScene() {
  cancelLoading();
  const currentLoad = loadId;
  clearModel();
  ui.showLoading(file);
  ui.setStatus(`Loading ${file.name}`);
  try {
    const splat = new SplatMesh({
      url: file.url,
      fileName: file.name,
      fileType: file.fileType,
      blindData: false,
      onProgress({ loaded, total, stage }) {
        if (currentLoad === loadId) {
          ui.showLoading(
            file,
            loaded,
            stage === "download" ? total || file.size : total,
            stage,
          );
        }
      },
    });
    pendingSplat = splat;
    await splat.initialized;
    if (currentLoad !== loadId) return;
    pendingSplat = null;
    activeSplat = splat;
    scene.add(splat);
    splat.rotation.x = file.rotationX;
    splat.updateMatrixWorld(true);
    frameSplat(splat);
    ui.showModelInfo(file, splat.numSplats);
    requestRender();
  } catch (error) {
    if (currentLoad !== loadId) return;
    pendingSplat?.dispose();
    pendingSplat = null;
    clearModel();
    ui.showRetry();
    ui.setStatus(`Could not load ${file.name}`);
    ui.showToast(`Could not load ${file.name}: ${error.message}`);
    console.error(`Failed to load ${file.name}`, error);
  } finally {
    if (currentLoad === loadId) ui.clearLoading();
  }
}

function resizeRenderer() {
  rendererState.resize(viewport);
  rendererState.denoiser?.setSize(viewport.clientWidth, viewport.clientHeight);
}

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
  clearModel();
  disposeRendererState(rendererState);
  disposeRendererState(retiringRendererState);
  ui.dispose();
});

resizeRenderer();
if (rendererState.failureMessage) {
  ui.showToast(`${rendererState.failureMessage} Using WebGL2.`);
}
rendererState.renderer.setAnimationLoop(renderFrame);

document.querySelector("#load-scene").addEventListener("click", loadScene);
void loadScene();
