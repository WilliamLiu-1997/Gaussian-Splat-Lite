import { Box2, Group, PerspectiveCamera, Scene, Vector2 } from "three";
import { createRenderer } from "../../shared/exampleRenderer.js";
import { requestedBackend } from "../../shared/rendererBackend.js";
import { bindBackendSelect } from "../shared/backendSelect.js";
import { mountExampleShell } from "../shared/exampleShell.js";
import { bindBoxDrag } from "./drag.js";
import { createDuck } from "./duck.js";
import { createEnvironment } from "./environment.js";
import { createFluid } from "./fluid.js";
import { createMotion } from "./motion.js";
import { createWaterRefraction } from "./refraction.js";
import { createRoom } from "./room.js";
import { createSetup } from "./setups.js";
import { roomBounds } from "./studio.js";
import { createGlass } from "./vessel.js";
import { createWater } from "./water.js";

const shell = mountExampleShell({
  title: "Water Simulation",
  viewportLabel: "Three-dimensional splat water",
  info: "Shake the water or send sea waves through it: choose under Controls → Action. Middle-drag, Ctrl-drag, or double-click and drag to do it by hand.",
});
const camera = new PerspectiveCamera(31, 1, 0.06, 160);
const framingBounds = roomBounds.clone().expandByScalar(-camera.near);
const scene = new Scene();
// The room that the water stands in, and that it and the glass reflect.
const room = createRoom();
const vessel = new Group();
scene.add(vessel, room.mesh);
// The container stays in the room, this far clear of its walls.
const clearance = 0.5;
const actionPicker = document.querySelector("#action");
const actButton = document.querySelector("#act");
const countSlider = document.querySelector("#water-count");
const countOutput = document.querySelector('output[for="water-count"]');
const backendPicker = document.querySelector("#backend");
// What the button does, and what the edit gesture does.
const actions = {
  shake: {
    label: "Shake",
    drag: "move the setup",
    run: () => motion.shake(),
  },
  sea: {
    label: "Swell",
    drag: "send sea waves the way of each stroke: a faster stroke sends taller ones, and they keep coming until you let go",
    run: () => motion.swell(),
  },
};
const selectBackend = bindBackendSelect(setBackend);
let active;
let water;
let duck;
let duckMesh;
let glass;
let refraction;
let environment;
let fluid;
let motion;
let setup;
let unbindDrag;
let lastTime;
let disposed = false;

function frameVessel() {
  camera.position
    .set(1.25, 5.2, 5.1)
    .multiplyScalar(setup.size * Math.max(1, 0.96 / camera.aspect))
    .add(vessel.position);
  framingBounds.clampPoint(camera.position, camera.position);
  camera.lookAt(vessel.position.x, 0.33, vessel.position.z);
  camera.updateMatrixWorld();
  active.controls.setCamera(camera);
  active.requestFrame();
}

function draw(time = performance.now()) {
  if (disposed || lastTime === undefined || document.hidden) return;
  const ready = active.canDraw(draw, true);
  if (ready) {
    const seconds = Math.max(0, Math.min(0.04, (time - lastTime) / 1000));
    if (seconds > 0) {
      // motion.update steps the fluid before the duck samples it and the water redraws.
      const acceleration = motion.update(seconds);
      duck.update(seconds, acceleration);
      water.update();
    }
    lastTime = time;
    water.setView(camera);
    glass.setView(camera);
    room.update(vessel.position, setup.size);
    levelMirror();
    active.draw(refraction);
  }
  shell.stats.update(time, ready);
}

// The surface mirrors the duck, at the height of the water under it.
function levelMirror() {
  const { x, z } = duck.object.position;
  const { mirror } = refraction;
  mirror.level = vessel.position.y + fluid.surfaceHeight(x, z);
  mirror.area.copy(setup.fluid.bounds);
  mirror.area.min.x += vessel.position.x;
  mirror.area.max.x += vessel.position.x;
  mirror.area.min.y += vessel.position.z;
  mirror.area.max.y += vessel.position.z;
}

function clearWater() {
  lastTime = undefined;
  active?.renderer.setAnimationLoop(null);
  unbindDrag?.();
  unbindDrag = undefined;
  water?.dispose(active?.splats);
  water = undefined;
  glass?.dispose(active?.splats);
  glass = undefined;
  duckMesh?.removeFromParent();
  duckMesh?.dispose();
  duckMesh = undefined;
  if (refraction) {
    active.controls.raycastLayers.disable(refraction.waterLayer);
    active.controls.raycastLayers.disable(refraction.solidLayer);
    refraction.dispose();
  }
  refraction = undefined;
  environment?.dispose();
  environment = undefined;
}

function disposeObject(object) {
  object.removeFromParent();
  const resources = new Set();
  object.traverse((child) => {
    if (!child.isMesh) return;
    resources.add(child.geometry);
    resources.add(child.material);
  });
  for (const resource of resources) resource.dispose();
}

async function startWater() {
  // The surroundings as they are without the container: its shadow moves
  // with it, so it is left out too.
  environment = createEnvironment(active.splats, roomBounds);
  room.update(vessel.position, setup.size, false);
  await environment.update(scene, [vessel]);
  if (disposed) return;
  refraction = createWaterRefraction(
    active.splats,
    scene,
    camera,
    1,
    environment.mirror,
  );
  // The camera controls pick the water too.
  active.controls.raycastLayers.enable(refraction.waterLayer);
  active.controls.raycastLayers.enable(refraction.solidLayer);
  // The walls of the tank stand around the water and are drawn with it. Its
  // base lies under the water, and shows through it.
  glass = createGlass(environment.backdrop);
  glass.walls.layers.set(refraction.waterLayer);
  duckMesh = duck.draw();
  refraction.addSolid(duckMesh);
  vessel.add(glass.walls, glass.base);
  unbindDrag = bindBoxDrag(
    active,
    camera,
    setup.object,
    motion,
    () => actionPicker.value,
  );
  await buildWater();
}

async function buildWater() {
  lastTime = undefined;
  active.renderer.setAnimationLoop(null);
  shell.showLoading({ name: "Water Simulation", size: 0 });
  shell.setLoadingDetail("Generating water splats…");

  water?.dispose(active.splats);
  water = createWater({
    fluid,
    refraction,
    environment,
    count: countSlider.valueAsNumber,
  });
  vessel.add(water.object);
  const meshes = [...water.meshes, glass.walls, glass.base, duckMesh];
  await Promise.all(meshes.map((mesh) => mesh.initialized));
  if (disposed) return;
  water.update();
  water.setView(camera);
  glass.setView(camera);
  room.update(vessel.position, setup.size);
  levelMirror();
  shell.setLoadingDetail("Preparing shaders…");
  await refraction.prepareModifiers(meshes);
  if (disposed) return;
  await refraction.prepare();
  if (disposed) return;
  // Warm the final composite before dismissing the loading screen.
  active.draw(refraction);

  const waterCount = water.meshes[0].numSplats;
  const tankCount = glass.walls.numSplats + glass.base.numSplats;
  const duckCount = duckMesh.numSplats;
  shell.showReady(
    { name: "Water Simulation" },
    waterCount + tankCount + duckCount,
  );
  document.querySelector("#file-stats").textContent =
    `Splats · Water ${waterCount.toLocaleString()} · Tank ${tankCount.toLocaleString()} · Duck ${duckCount.toLocaleString()}`;
  lastTime = performance.now();
  countSlider.disabled = false;
  active.renderer.setAnimationLoop((time) => {
    active.controls.update(time);
    draw(time);
  });
}

function initSetup() {
  setup = createSetup();
  vessel.add(setup.object);
  fluid = createFluid(setup.fluid);
  const { min, max } = setup.fluid.bounds;
  motion = createMotion(
    vessel,
    fluid,
    new Box2(
      new Vector2(
        roomBounds.min.x - min.x + clearance,
        roomBounds.min.z - min.y + clearance,
      ),
      new Vector2(
        roomBounds.max.x - max.x - clearance,
        roomBounds.max.z - max.y - clearance,
      ),
    ),
  );
  duck = createDuck(fluid);
  vessel.add(duck.object);
  frameVessel();
}

function clearSetup() {
  disposeObject(setup.object);
  duck.object.removeFromParent();
}

async function setBackend(backend) {
  countSlider.disabled = true;
  const next = await createRenderer(
    backend,
    scene,
    camera,
    () => active?.requestFrame(),
    { alpha: true },
  );
  if (disposed) {
    await next.dispose();
    return;
  }
  clearWater();
  await active?.dispose();
  if (disposed) {
    await next.dispose();
    return;
  }
  active = next;
  active.mount(shell.viewport, shell.toolbar);
  shell.bindCameraMode(active.controls);
  active.controls.minDistance = 0.025;
  active.controls.maxDistance = 100;
  active.controls.flySpeedMultiplier = 0.08;
  if (setup) active.controls.setCamera(camera);
  else initSetup();
  await startWater();
  return active.backend;
}

function chooseAction() {
  const { label, drag } = actions[actionPicker.value];
  actButton.textContent = label;
  document.querySelector("#act-hint").textContent =
    `Middle-drag, Ctrl-drag, or double-click and drag to ${drag}. On touchscreens, double-tap and drag.`;
}

function showCount() {
  countOutput.value = countSlider.valueAsNumber.toLocaleString("en-US");
}

async function changeCount() {
  countSlider.disabled = true;
  backendPicker.disabled = shell.controlsReset.disabled = true;
  try {
    await buildWater();
  } catch (error) {
    if (!disposed) shell.showError(error);
  } finally {
    backendPicker.disabled = shell.controlsReset.disabled = false;
  }
}

countSlider.addEventListener("input", showCount);
countSlider.addEventListener("change", changeCount);
actionPicker.addEventListener("change", chooseAction);
chooseAction();
actButton.addEventListener("click", () => {
  if (motion) actions[actionPicker.value].run();
});
shell.resetViewButton.addEventListener("click", frameVessel);
shell.controlsReset.addEventListener("click", () => {
  motion.reset();
  duck.reset();
  water.update();
  frameVessel();
  const countChanged = countSlider.value !== countSlider.defaultValue;
  countSlider.value = countSlider.defaultValue;
  showCount();
  if (countChanged && active.backend === "webgpu") void changeCount();
  else void selectBackend("webgpu");
});
window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  disposed = true;
  clearWater();
  if (setup) clearSetup();
  room.dispose();
  shell.stats.dispose();
  active?.dispose();
});
const backend = requestedBackend({ useExamplePreference: true });
room.ready
  .then(() => {
    if (!disposed)
      return selectBackend(backend === "webgl" ? "webgl-fallback" : backend);
  })
  .catch(shell.showError);
