import {
  DoubleSide,
  FrontSide,
  Matrix4,
  PerspectiveCamera,
  Scene,
  Sphere,
  Vector3,
} from "three";
import { createRenderer } from "../../shared/exampleRenderer.js";
import { mountExampleShell } from "../../shared/exampleShell.js";
import { createGlobe } from "./globe.js";

import { bindTileQueues } from "./tileQueues.js";
import {
  cameraFar,
  cameraNear,
  createTilePass,
  setMaterialSide,
} from "./tileRendering.js";
import { createTileStatus } from "./tileStatus.js";
import { createTileset } from "./tileset.js";

const file = { name: "tileset.json", size: 0 };
const shell = mountExampleShell({
  title: "3D Tiles",
  viewportLabel: "Jastrzębia Góra on the globe",
  info: "This example uses 3D Tiles to stream Gaussian splats on a globe.",
});
const originalSplats = 103_518_942;
const credits = document.querySelector(".tile-credits");
document.querySelector(".statusbar").append(credits);
credits.querySelector(".original-count").textContent =
  originalSplats.toLocaleString();
const detail = document.querySelector("#tile-detail");
const scene = new Scene();
const camera = new PerspectiveCamera(45, 1, cameraNear, cameraFar);
camera.position.set(12_000_000, 0, 0);
camera.lookAt(0, 0, 0);

let tiles;
let tilePass;
let updateStatus;
let releaseQueues;
let globe;
let active;
let ready = false;
let disposed = false;

function resetView() {
  const bounds = new Sphere();
  if (!tiles.getBoundingSphere(bounds)) return;
  const up = globe.ellipsoid.getPositionToNormal(bounds.center, new Vector3());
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
  for (const layer of [tiles, globe])
    layer.setResolutionFromRenderer(camera, active.renderer);
}

function render(time) {
  if (document.hidden) return;
  active.controls.update(time);
  const draw = active.canDraw(active.requestFrame);
  if (draw) active.draw(tilePass);
  if (shell.stats.update(time, draw) && ready) updateStatus();
}

async function start() {
  active = await createRenderer(
    "webgl",
    scene,
    camera,
    () => active?.requestFrame(),
    { alpha: true },
  );
  if (disposed) return active.dispose();
  globe = createGlobe(active.renderer);
  tiles = createTileset();
  updateStatus = createTileStatus(tiles);
  tilePass = createTilePass(active.renderer, scene, camera, tiles, globe);
  releaseQueues = bindTileQueues(active.controls, [tiles, globe]);
  active.mount(shell.viewport, shell.toolbar);
  active.controls.minDistance = 0;
  active.controls.setEllipsoid(globe.ellipsoid);
  shell.bindCameraMode(active.controls);
  for (const layer of [tiles, globe]) {
    layer.setCamera(camera);
    layer.addEventListener("needs-update", active.requestFrame);
    layer.addEventListener("needs-render", active.requestFrame);
    layer.addEventListener("load-model", ({ scene }) => {
      setMaterialSide(scene, layer === globe ? DoubleSide : FrontSide);
    });
    layer.addEventListener("load-error", ({ tile }) => {
      if (!tile || (!ready && layer === tiles)) {
        shell.showError(
          new Error(
            layer === tiles
              ? "Could not load the Jas tileset."
              : "Could not load Cesium World Terrain.",
          ),
        );
        active.renderer.setAnimationLoop(null);
      }
    });
  }

  tiles.addEventListener("load-root-tileset", resetView);
  tiles.addEventListener("tile-visibility-change", ({ visible }) => {
    if (visible && !ready && !disposed) {
      ready = true;
      shell.showReady(file, originalSplats);
      updateStatus();
    }
  });
  function updateDetail() {
    // Each half of the slider halves the screen-space error: 32, 16, then 8 px.
    tiles.errorTarget = 32 * 2 ** (-detail.valueAsNumber / 50);
    active.requestFrame();
  }
  detail.addEventListener("input", updateDetail);
  shell.controlsReset.addEventListener("click", () => {
    detail.value = detail.defaultValue;
    updateDetail();
  });
  shell.resetViewButton.addEventListener("click", resetView);
  window.addEventListener("resize", resize);
  resize();
  updateDetail();
  active.renderer.setAnimationLoop(render);
}

window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  disposed = true;
  window.removeEventListener("resize", resize);
  releaseQueues?.();
  tiles?.dispose();
  globe?.dispose();
  active?.dispose();
  shell.stats.dispose();
});

start().catch(shell.showError);
