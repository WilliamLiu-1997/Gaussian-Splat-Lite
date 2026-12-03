import { RadStreamScheduler } from "gaussian-splat-lite";
import { LoadingManager, PerspectiveCamera, Scene } from "three";
import {
  createRenderer,
  getStorageLimits,
} from "../../../shared/exampleRenderer.js";
import { formatStreamStats } from "../../../shared/fileMeta.js";
import { requestedBackend } from "../../../shared/rendererBackend.js";
import { replaceRenderer } from "../../../shared/replaceRenderer.js";
import { bindBackendSelect } from "../backendSelect.js";
import { mountExampleShell } from "../exampleShell.js";
import { bindPerformanceMode } from "../performanceMode.js";
import { showScanCredits } from "../scanCredits.js";
import { createStreamControls } from "./streamControls.js";

const originalSplats = 106_447_647;

export function mountJasStream(title, Scheduler, path) {
  const file = { name: path.split("/").pop(), size: 0 };
  const shell = mountExampleShell({
    title,
    viewportLabel: "Jastrzębia Góra scan",
    info: `This example streams the Jastrzębia Góra scan in ${title === "Streaming SOG" ? "SOG" : title} format.`,
  });
  showScanCredits(originalSplats);
  const output = document.querySelector("#file-stats");
  const scene = new Scene();
  const camera = new PerspectiveCamera(45, 1, 0.25, 20_000);
  let active;
  let stream;
  let disposed = false;

  const controls = createStreamControls(
    Scheduler === RadStreamScheduler,
    shell.controlsReset,
    (key, value) => {
      if (!stream) return;
      if (key === "maxResidentCpuBytes" || key === "maxResidentGpuBytes") {
        // Reset can change both cache limits in the same turn.
        queueMicrotask(() => {
          if (stream && stream[key] !== value) void load();
        });
      } else {
        stream[key] = value;
      }
      requestFrame();
    },
  );
  const selectBackend = bindBackendSelect(setBackend);
  const performanceMode = bindPerformanceMode((enabled) =>
    active.setPerformanceMode(enabled),
  );

  // A redirected manifest resolves relative assets against the private Blob origin.
  const manager = new LoadingManager();
  manager.setURLModifier((value) => {
    const url = new URL(value, document.baseURI);
    return url.hostname.endsWith(".private.blob.vercel-storage.com")
      ? `/api/blob${url.pathname}`
      : url.href;
  });

  function requestFrame() {
    active?.requestFrame();
  }

  function resetView() {
    // Original scan view expressed in local east, up, south coordinates.
    camera.position.set(-677.401163, 453.078111, 986.60054);
    camera.lookAt(-677.401163, -220.243804, 9.19776);
    camera.updateMatrixWorld();
    active?.controls.setCamera(camera);
    requestFrame();
  }

  function disposeStream() {
    stream?.group.removeFromParent();
    stream?.dispose();
    stream = undefined;
  }

  async function load() {
    disposeStream();
    const next = new Scheduler({
      ...controls.readOptions(),
      onChange: requestFrame,
    });
    controls.initializeDefaults(next);
    stream = next;
    next.setCamera(camera);
    next.setResolutionFromRenderer?.(camera, active.renderer);
    // Preserve the scan's orientation in the same local frame as the camera.
    next.group.rotation.set(3.141528697, -0.035038903, 0.000137982);
    scene.add(next.group);
    next.group.updateMatrixWorld(true);
    shell.showLoading(file);
    try {
      const id = next.addSource({
        url: new URL(`/api/blob/${path}`, document.baseURI).href,
        manager,
      });
      await next.getSource(id).initialized;
      await next.firstRenderable;
      if (stream !== next) return;
      shell.showReady(file, originalSplats);
      output.textContent = formatStreamStats(next.stats);
    } catch (error) {
      if (stream === next) shell.showError(error);
    }
  }

  function render(time) {
    if (document.hidden) return;
    active.controls.update(time);
    stream?.update();
    const draw = active.canDraw(requestFrame);
    if (draw) active.draw();
    if (shell.stats.update(time, draw) && stream)
      output.textContent = formatStreamStats(stream.stats);
  }

  async function setBackend(backend) {
    const next = await createRenderer(backend, scene, camera, requestFrame, {
      requiredLimits:
        backend === "webgpu" ? await getStorageLimits() : undefined,
      maxPixelRatio: Number.POSITIVE_INFINITY,
      onResize: () =>
        stream?.setResolutionFromRenderer?.(camera, active.renderer),
    });
    await replaceRenderer(active, next, {
      toolbar: shell.toolbar,
      clearModel: disposeStream,
      isDisposed: () => disposed,
      activate(state) {
        active = state;
        state.controls.minDistance = 0;
        state.mount(shell.viewport);
        state.setPerformanceMode(performanceMode.checked);
        shell.bindCameraMode(state.controls);
      },
    });
    if (disposed) return;
    active.renderer.setAnimationLoop(render);
    await load();
    return next.backend;
  }

  shell.controlsReset.addEventListener("click", () => selectBackend("webgpu"));
  shell.resetViewButton.addEventListener("click", resetView);
  window.addEventListener("pagehide", (event) => {
    if (event.persisted) return;
    disposed = true;
    disposeStream();
    active?.dispose();
    shell.stats.dispose();
  });

  resetView();
  selectBackend(requestedBackend({ useExamplePreference: true })).catch(
    shell.showError,
  );
}
