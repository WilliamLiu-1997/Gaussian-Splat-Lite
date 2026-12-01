import { GaussianSplatRenderer } from "gaussian-splat-lite";
import * as THREE from "three";
import { WebGPURenderer } from "three/webgpu";

import { CameraController } from "./cameraController.js";
import { createFrameGate } from "./frameGate.js";
import { createViewerDenoise } from "./viewerDenoise.js";
import { ViewerInspector } from "./viewerInspector.js";
import { createViewportResize } from "./viewportResize.js";

/** Three's own adapter request, so large scenes can ask for its storage limits. */
export async function getStorageLimits() {
  const adapter = await navigator.gpu
    ?.requestAdapter({
      powerPreference: "high-performance",
      featureLevel: "compatibility",
      xrCompatible: false,
    })
    .catch(() => null);
  if (adapter)
    return {
      maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize,
      maxBufferSize: adapter.limits.maxBufferSize,
    };
}

export async function createRenderer(
  backend,
  scene,
  camera,
  onDirty,
  {
    alpha,
    requiredLimits,
    onFirstFrameComplete = onDirty,
    beforeDraw,
    onResize,
    maxPixelRatio = 2,
  } = {},
) {
  const options = {
    alpha,
    powerPreference: "high-performance",
    reversedDepthBuffer: true,
  };
  let renderer;
  let activeBackend = backend;
  if (backend === "webgl") {
    renderer = new THREE.WebGLRenderer(options);
  } else {
    renderer = new WebGPURenderer({
      ...options,
      requiredLimits,
      forceWebGL: backend === "webgl-fallback",
    });
    await renderer.init();
    activeBackend = renderer.backend.isWebGPUBackend
      ? "webgpu"
      : "webgl-fallback";
  }
  renderer.domElement.tabIndex = -1;
  let splats;
  let controls;
  let frameGate;
  let needsFrame = true;
  let performanceDenoiser;
  const overlay = new THREE.Scene();
  try {
    splats = new GaussianSplatRenderer({ renderer, onDirty });

    controls = new CameraController(renderer, scene, camera, {
      worldUp: camera.up,
      damping: 0.1,
    });
    overlay.add(controls.indicator);
    frameGate = createFrameGate(renderer, onFirstFrameComplete);
  } catch (error) {
    controls?.dispose();
    splats?.dispose();
    await renderer.dispose();
    throw error;
  }

  const viewportSize = createViewportResize(
    renderer,
    camera,
    maxPixelRatio,
    onDirty,
    () => {
      performanceDenoiser?.setSize();
      onResize?.();
    },
  );

  function attachInspector(toolbar) {
    if (!renderer.isWebGPURenderer) return;
    if (!(renderer.inspector instanceof ViewerInspector)) {
      renderer.inspector = new ViewerInspector();
    }
    toolbar.prepend(renderer.inspector.domElement);
  }

  return {
    frameGate,
    backend: activeBackend,
    renderer,
    splats,
    controls,
    attachInspector,
    mount(viewport, toolbar) {
      THREE.ColorManagement.workingColorSpace = renderer.isWebGPURenderer
        ? THREE.SRGBColorSpace
        : THREE.LinearSRGBColorSpace;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      if (renderer.domElement.parentNode !== viewport) {
        viewport.append(renderer.domElement);
      }
      controls.addEventListener("update", onDirty);
      scene.add(splats);
      if (toolbar) attachInspector(toolbar);
      viewportSize.mount(viewport);
    },
    requestFrame() {
      needsFrame = true;
      performanceDenoiser?.invalidate();
    },
    setPerformanceMode(enabled) {
      if (enabled) {
        performanceDenoiser ??= createViewerDenoise(renderer, scene, camera, {
          mode: "performance",
        });
      }
      splats.stochastic = enabled;
      this.requestFrame();
    },
    canDraw(onReady, continuous = false) {
      return (
        (performanceDenoiser?.needsRender || needsFrame || continuous) &&
        frameGate.isReady(onReady)
      );
    },
    draw(postProcess = performanceDenoiser) {
      // Changes reported during this draw still need another frame.
      needsFrame = false;
      // Changing the drawing buffer clears the canvas. Do it only once a draw can replace it.
      viewportSize.apply();
      beforeDraw?.();
      if (postProcess) postProcess.render();
      else renderer.render(scene, camera);
      if (controls.indicator.visible) {
        const autoClear = renderer.autoClear;
        renderer.autoClear = false;
        try {
          renderer.render(overlay, camera);
        } finally {
          renderer.autoClear = autoClear;
        }
      }
      frameGate.submitted();
      // WebGL may still draw stochastic frames while a sorted order is pending.
      if (
        performanceDenoiser &&
        !splats.stochastic &&
        !splats.stochasticActive
      ) {
        performanceDenoiser.dispose();
        performanceDenoiser = null;
        needsFrame = true;
      }
    },
    dispose() {
      splats.removeFromParent();
      renderer.domElement.remove();
      renderer.setAnimationLoop(null);
      viewportSize.dispose();
      frameGate.dispose();
      controls.removeEventListener("update", onDirty);
      controls.dispose();
      performanceDenoiser?.dispose();
      splats.dispose();
      return renderer.dispose();
    },
  };
}

/**
 * Swap the page to a renderer for `backend` and return it, or undefined when
 * the page was disposed meanwhile. `prepare(next)` runs with the new canvas
 * mounted while the previous renderer still draws; `activate(next)` hands the
 * page over.
 */
export async function replaceRenderer(
  previous,
  backend,
  { scene, camera, onDirty, viewport, toolbar, prepare, activate, isDisposed },
) {
  let next;
  let activated = false;
  try {
    next = await createRenderer(backend, scene, camera, onDirty);
    if (isDisposed()) return;
    if (previous) {
      next.controls.minDistance = previous.controls.minDistance;
      next.controls.flySpeedMultiplier = previous.controls.flySpeedMultiplier;
    }
    next.mount(viewport, null);
    await prepare?.(next);
    if (isDisposed()) return;
    activate(next);
    activated = true;
  } catch (error) {
    if (!isDisposed() && previous && next) {
      previous.mount(viewport, null);
      onDirty();
    }
    throw error;
  } finally {
    if (next && !activated) await next.dispose();
  }

  // The previous Inspector releases its console hook during renderer disposal.
  try {
    await previous?.dispose();
    if (!isDisposed()) next.attachInspector(toolbar);
  } catch (error) {
    console.error("Renderer cleanup or Inspector setup failed", error);
  }
  if (!isDisposed()) return next;
}
