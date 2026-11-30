import {
  DoubleSide,
  FrontSide,
  Matrix4,
  PerspectiveCamera,
  Scene,
  Sphere,
  Vector3,
} from "three";
import { createRenderer } from "../exampleRenderer.js";
import { mountExampleShell } from "../exampleShell.js";
import { bindPerformanceMode } from "../performanceMode.js";
import { createGlobe } from "./globe.js";
import { bindTileQueues } from "./tileQueues.js";
import {
  cameraFar,
  cameraNear,
  createTileUpdate,
  setMaterialSide,
} from "./tileRendering.js";

export function mountGlobeExample({
  title,
  info,
  originalSplats,
  createContent,
}) {
  const file = {
    name: document.querySelector("#loading-name").textContent,
    size: 0,
  };
  const shell = mountExampleShell({
    title,
    info,
    viewportLabel: "Jastrzębia Góra on the globe",
  });
  document.querySelector(".statusbar").insertAdjacentHTML(
    "beforeend",
    `
<div class="tile-credits">
      <span>JastrebiaGora</span> ·
      <span>${originalSplats.toLocaleString()} splats</span> ·
      <span>Scan by <a href="https://www.linkedin.com/in/andrii-shramko/" target="_blank" rel="noreferrer">Andrii Shramko</a>, <a href="https://teleportour.com" target="_blank" rel="noreferrer">Teleportour</a></span> ·
      <span>Terrain by Cesium</span> · <span>Imagery by Esri</span>
    </div>`,
  );
  const scene = new Scene();
  const camera = new PerspectiveCamera(45, 1, cameraNear, cameraFar);
  camera.position.set(12_000_000, 0, 0);
  camera.lookAt(0, 0, 0);

  let content;
  let layers;
  let updateTiles;
  let releaseQueues;
  let globe;
  let active;
  let ready = false;
  let disposed = false;

  const panel = document.querySelector(".options-content");
  panel.insertAdjacentHTML(
    "afterbegin",
    `<section class="option-group">
    <div class="option-group-heading"><h3>Performance &amp; diagnostics</h3></div>
  </section>`,
  );
  const performanceMode = bindPerformanceMode(
    (enabled) => active?.setPerformanceMode(enabled),
    panel.querySelector(".option-group-heading"),
  );

  function resetView() {
    const bounds = new Sphere();
    if (!content.getBoundingSphere(bounds)) return;
    const up = globe.ellipsoid.getPositionToNormal(
      bounds.center,
      new Vector3(),
    );
    const south = new Vector3(0, 0, -1).projectOnPlane(up).normalize();
    const west = new Vector3().crossVectors(south, up);
    const target = bounds.center.addScaledVector(west, bounds.radius * 0.07);
    camera.position
      .copy(target)
      .addScaledVector(south, bounds.radius * 0.45)
      .addScaledVector(up, bounds.radius * 0.31);
    camera.quaternion.setFromRotationMatrix(
      new Matrix4().lookAt(camera.position, target, up),
    );
    camera.updateMatrixWorld();
    active.controls.setCamera(camera);
    active.requestFrame();
  }

  function resize() {
    active.renderer.setPixelRatio(window.devicePixelRatio);
    active.resize(shell.viewport);
    for (const layer of layers)
      layer.setResolutionFromRenderer(camera, active.renderer);
    content.resize?.();
  }

  function render(time) {
    if (document.hidden) return;
    active.controls.update(time);
    content.update?.();
    const draw = active.canDraw(active.requestFrame);
    if (draw) active.draw();
    if (shell.stats.update(time, draw) && ready) content.updateStatus();
  }

  function showReady() {
    if (disposed || ready) return;
    ready = true;
    shell.showReady(file, originalSplats);
    content.updateStatus();
  }

  function showError(error) {
    if (disposed) return;
    shell.showError(error);
    active?.renderer.setAnimationLoop(null);
  }

  async function start() {
    active = await createRenderer(
      "webgl",
      scene,
      camera,
      () => active?.requestFrame(),
      { alpha: true, beforeDraw: () => updateTiles() },
    );
    if (disposed) return active.dispose();
    globe = createGlobe(active.renderer);
    content = createContent({
      camera,
      scene,
      renderer: active.renderer,
      controlsReset: shell.controlsReset,
      requestFrame: active.requestFrame,
      resetView,
      showReady,
      showError,
    });
    layers = content.tiles ? [globe, content.tiles] : [globe];
    updateTiles = createTileUpdate(scene, camera, layers, globe);
    active.renderer.localClippingEnabled = true;
    active.setPerformanceMode(performanceMode.checked);
    releaseQueues = bindTileQueues(active.controls, layers);
    active.mount(shell.viewport, shell.toolbar);
    active.controls.minDistance = 0;
    active.controls.setEllipsoid(globe.ellipsoid);
    shell.bindCameraMode(active.controls);
    for (const layer of layers) {
      layer.setCamera(camera);
      layer.addEventListener("needs-update", active.requestFrame);
      layer.addEventListener("needs-render", active.requestFrame);
      layer.addEventListener("load-model", ({ scene }) => {
        setMaterialSide(scene, layer === globe ? DoubleSide : FrontSide);
      });
      layer.addEventListener("load-error", ({ tile }) => {
        if (!tile || (!ready && layer === content.tiles)) {
          showError(
            new Error(
              layer === globe
                ? "Could not load Cesium World Terrain."
                : "Could not load the Jas tileset.",
            ),
          );
        }
      });
    }

    shell.resetViewButton.addEventListener("click", resetView);
    window.addEventListener("resize", resize);
    resize();
    active.renderer.setAnimationLoop(render);
    await content.load?.();
  }

  window.addEventListener("pagehide", (event) => {
    if (event.persisted) return;
    disposed = true;
    window.removeEventListener("resize", resize);
    releaseQueues?.();
    content?.dispose();
    globe?.dispose();
    active?.dispose();
    shell.stats.dispose();
  });

  start().catch(showError);
}
