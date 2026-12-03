import { SplatMesh } from "gaussian-splat-lite";
import {
  ColorManagement,
  ImageLoader,
  LinearSRGBColorSpace,
  MathUtils,
  PerspectiveCamera,
  Scene,
} from "three";
import { createRenderer } from "../../shared/exampleRenderer.js";
import { requestedBackend } from "../../shared/rendererBackend.js";
import { replaceRenderer } from "../../shared/replaceRenderer.js";
import { bindBackendSelect } from "../shared/backendSelect.js";
import { mountExampleShell } from "../shared/exampleShell.js";
import { junkShop as file } from "../shared/models.js";
import { cropToGlass } from "./glassInterior.js";
import { createGlassPass } from "./glassPass.js";

const shell = mountExampleShell({
  title: "Glass Refraction",
  viewportLabel: "The Junk Shop inside glass",
  info: "Orbit the glass to see the shelves shift across its faces. Adjust the refractive index or switch to a sphere in Controls.",
});
document.querySelector(".statusbar").append(document.querySelector("#credits"));
const scene = new Scene();
const camera = new PerspectiveCamera(45, 1, 0.03, 100);
const shape = document.querySelector("#shape");
const ranges = document.querySelectorAll(".range-input");
const selectBackend = bindBackendSelect(setBackend);
let active;
let model;
let pass;
let disposed = false;

function resetView() {
  const elevation = MathUtils.degToRad(20);
  const distance = 4.9 * Math.max(1, 1 / camera.aspect);
  camera.position.set(
    0,
    distance * Math.sin(elevation),
    distance * Math.cos(elevation),
  );
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  active.controls.setCamera(camera);
  active.requestFrame();
}

function applyGlass() {
  if (!pass) return;
  pass.setShape(shape.value);
  model.setParameter("glassSphere", Number(shape.value === "sphere"));
  for (const input of ranges) {
    pass.material[input.id] = input.valueAsNumber;
    document.querySelector(`output[for="${input.id}"]`).value = input.value;
  }
  active.requestFrame();
}

function draw(time = performance.now()) {
  const ready = active.canDraw(draw);
  if (ready) active.draw(pass);
  shell.stats.update(time, ready);
}

function clearModel() {
  model?.removeFromParent();
  model?.dispose();
  model = undefined;
  pass?.dispose();
  pass = undefined;
}

async function setBackend(backend) {
  const next = await createRenderer(backend, scene, camera, () =>
    active?.requestFrame(),
  );
  await replaceRenderer(active, next, {
    toolbar: shell.toolbar,
    clearModel,
    isDisposed: () => disposed,
    activate(state) {
      active = state;
      state.mount(shell.viewport);
      // Keep lighting and transmission in linear space on every backend.
      ColorManagement.workingColorSpace = LinearSRGBColorSpace;
      shell.bindCameraMode(state.controls);
    },
  });
  if (disposed) return;
  shell.showLoading(file);
  try {
    model = new SplatMesh({
      url: file.url,
      fileType: file.fileType,
      blindData: false,
      onProgress: shell.loadProgress(file),
    });
    const [, panorama] = await Promise.all([
      model.initialized,
      new ImageLoader().loadAsync(
        new URL("./atelier.webp", import.meta.url).href,
      ),
    ]);
    if (disposed) return;
    model.rotation.x = file.rotationX;
    model.scale.setScalar(0.22);
    model.position.y = -0.53;
    scene.add(model);
    model.setShaderModifiers([cropToGlass(active.splats.maxStdDev)]);
    pass = createGlassPass(active.renderer, scene, camera, panorama);
    applyGlass();
    resetView();
    await active.splats.update({ scene, camera });
    if (disposed) return;
    shell.showReady(file, model.numSplats);
    active.renderer.setAnimationLoop((time) => {
      active.controls.update(time);
      draw(time);
    });
  } catch (error) {
    clearModel();
    if (!disposed) shell.showError(error);
  }
  return active.backend;
}

shape.addEventListener("change", applyGlass);
for (const input of ranges) input.addEventListener("input", applyGlass);
shell.resetViewButton.addEventListener("click", resetView);
shell.controlsReset.addEventListener("click", () => {
  shape.selectedIndex = 0;
  for (const input of ranges) input.value = input.defaultValue;
  applyGlass();
  void selectBackend("webgpu");
});
window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  disposed = true;
  clearModel();
  shell.stats.dispose();
  active?.dispose();
});

selectBackend(requestedBackend({ useExamplePreference: true })).catch(
  shell.showError,
);
