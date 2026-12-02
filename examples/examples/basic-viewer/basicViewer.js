import { SplatMesh } from "gaussian-splat-lite";
import * as THREE from "three";
import {
  createRenderer,
  getStorageLimits,
} from "../../shared/exampleRenderer.js";
import { frameBounds } from "../../shared/frameBounds.js";
import { requestedBackend } from "../../shared/rendererBackend.js";
import { switchViewerRenderer } from "../../shared/viewerBackend.js";
import { createViewerDenoise } from "../../shared/viewerDenoise.js";
import { createViewerHalfFloat } from "../../shared/viewerHalfFloat.js";
import { createExampleCameraModeSelector } from "../shared/exampleCameraMode.js";
import { junkShop as file } from "../shared/models.js";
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

let renderOnDemand = true;
let halfFloatBlending = true;
let denoiseEnabled = true;
let denoiserMode = "performance";
let msaa = false;
const backend = requestedBackend({ useExamplePreference: true });
let rendererState = null;

async function createRendererState(backend) {
  const state = await createRenderer(backend, scene, camera, requestRender, {
    alpha: true,
    requiredLimits: backend === "webgpu" ? await getStorageLimits() : undefined,
    onResize() {
      state.denoiser?.setSize();
    },
  });
  state.renderer.setClearColor(0x000000, 0);
  return state;
}

function activateRenderer(state, attachInspector = true) {
  rendererState = state;
  state.mount(viewport, attachInspector ? toolbar : null);
  bindCameraMode(state.controls);
}

activateRenderer(await createRendererState(backend));

function requestRender() {
  rendererState?.requestFrame();
  rendererState?.denoiser?.invalidate();
}

function renderFrame(time) {
  // Keep camera and LOD updates running while the GPU is busy.
  rendererState.controls.update(time);
  drawFrame(time);
}

function drawFrame(time = performance.now()) {
  const { denoiser, renderer, splats } = rendererState;
  // Replay a blocked draw without waiting for another animation tick.
  if (
    !rendererState.canDraw(drawFrame, !renderOnDemand || denoiser?.needsRender)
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

let viewerDisposed = false;
async function switchRendererBackend(backend) {
  await switchViewerRenderer(backend, {
    useExamplePreference: true,
    previous: rendererState,
    toolbar,
    create: createRendererState,
    activate: activateRenderer,
    clearModel() {
      cancelLoading();
      clearModel();
    },
    reload: loadScene,
    isDisposed: () => viewerDisposed,
    optionsPanel,
    reset: renderOptionsReset,
    renderOptionGroups,
    renderOptionActions,
    replaceDenoiser,
    renderFrame,
    ui,
  });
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
optionsPanel.setValue("rendererBackend", rendererState.backend);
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

renderOptionsReset.addEventListener("click", () => {
  optionsPanel.reset({ last: ["rendererBackend"] });
});

window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  viewerDisposed = true;
  cancelLoading();
  clearModel();
  rendererState.dispose();
  ui.dispose();
});

if (rendererState.backend !== backend) {
  ui.showToast("WebGPU is unavailable. Using the WebGL2 fallback.");
}
rendererState.renderer.setAnimationLoop(renderFrame);

document.querySelector("#load-scene").addEventListener("click", loadScene);
void loadScene();
