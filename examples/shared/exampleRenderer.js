import { GaussianSplatRenderer } from "gaussian-splat-lite";
import * as THREE from "three";
import { WebGPURenderer } from "three/webgpu";

import { CameraController } from "./cameraController.js";
import { createFrameGate } from "./frameGate.js";
import { bindGpuTime } from "./performanceStats.js";
import { createViewerDenoise } from "./viewerDenoise.js";
import { createViewportResize } from "./viewportResize.js";

async function loadViewerInspector() {
  // Three's Inspector reads localStorage during module initialization.
  try {
    return (await import("./viewerInspector.js")).ViewerInspector;
  } catch (error) {
    if (error.name !== "SecurityError") throw error;
  }
}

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
    requiredLimits,
    beforeDraw,
    onResize,
    maxPixelRatio = 2,
    cameraControls = true,
  } = {},
) {
  const options = {
    alpha: true,
    powerPreference: "high-performance",
    reversedDepthBuffer: true,
  };
  let renderer;
  let ViewerInspector;
  let activeBackend = backend;
  if (backend === "webgl") {
    renderer = new THREE.WebGLRenderer(options);
  } else {
    renderer = new WebGPURenderer({
      ...options,
      requiredLimits,
      forceWebGL: backend === "webgl-fallback",
    });
    [, ViewerInspector] = await Promise.all([
      renderer.init(),
      loadViewerInspector(),
    ]);
    activeBackend =
      renderer.coordinateSystem === THREE.WebGPUCoordinateSystem
        ? "webgpu"
        : "webgl-fallback";
  }
  renderer.domElement.tabIndex = -1;
  let splats;
  let controls;
  let frameGate;
  let frame;
  let needsFrame = true;
  let performanceDenoiser;
  const overlay = new THREE.Scene();
  try {
    splats = new GaussianSplatRenderer({ renderer, onDirty });

    if (cameraControls) {
      controls = new CameraController(renderer, scene, camera, {
        worldUp: camera.up,
        damping: 0.1,
      });
      overlay.add(controls.indicator);
    }
    frameGate = createFrameGate(renderer, onDirty);
  } catch (error) {
    controls?.dispose();
    await splats?.dispose();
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

  function render(postProcess) {
    beforeDraw?.();
    if (postProcess) postProcess.render();
    else renderer.render(scene, camera);
    if (controls?.indicator.visible) {
      const autoClear = renderer.autoClear;
      renderer.autoClear = false;
      try {
        renderer.render(overlay, camera);
      } finally {
        renderer.autoClear = autoClear;
      }
    }
  }

  function attachInspector(toolbar) {
    if (!ViewerInspector) return;
    if (!(renderer.inspector instanceof ViewerInspector)) {
      renderer.inspector = new ViewerInspector();
    }
    toolbar.prepend(renderer.inspector.domElement);
  }

  return {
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
      controls?.addEventListener("update", onDirty);
      scene.add(splats);
      if (toolbar) attachInspector(toolbar);
      frame = bindGpuTime(renderer, render, () => {
        needsFrame = true;
      });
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
      frame.draw(postProcess);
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
    async dispose() {
      this.denoiser?.dispose();
      this.halfFloat?.dispose();
      splats.removeFromParent();
      renderer.domElement.remove();
      renderer.setAnimationLoop(null);
      frame?.dispose();
      viewportSize.dispose();
      frameGate.dispose();
      controls?.removeEventListener("update", onDirty);
      controls?.dispose();
      performanceDenoiser?.dispose();
      await splats.dispose();
      return renderer.dispose();
    },
  };
}
