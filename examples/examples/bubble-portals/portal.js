import { PerspectiveCamera, Scene, Timer } from "three";
import {
  createRenderer,
  getStorageLimits,
} from "../../shared/exampleRenderer.js";
import { formatStreamStats } from "../../shared/fileMeta.js";
import { mountExampleShell } from "../shared/exampleShell.js";
import { createAudioOutput } from "./audio/audioOutput.js";
import { createBubbleSounds } from "./audio/bubbleSounds.js";
import { createWalkSounds } from "./audio/walkSounds.js";
import { syncLodCamera } from "./maps/lodCamera.js";
import { openMap, previewBudget } from "./maps/openMap.js";
import { createPortalControls } from "./portalControls.js";
import { createBubblePortals } from "./portals/bubblePortals.js";
import { bindWalkInput } from "./walk/walkInput.js";
import { createWalker } from "./walk/walker.js";

const shell = mountExampleShell({
  title: "Bubble Portals",
  viewportLabel: "First-person scene preview",
  info: "A portal to a different scene opens nearby every ten seconds. Walk back through it to return.",
  cameraModes: false,
  onRetry: () => (active ? loadScene() : location.reload()),
});
const scene = new Scene();
const timer = new Timer();
const camera = new PerspectiveCamera(70, 1, 0.025, 2000);
const fileMeta = document.querySelector("#file-meta");
const fileStats = document.querySelector("#file-stats");
const credits = document.createElement("div");
credits.className = "scene-credits";
fileMeta.after(credits);
const audio = createAudioOutput();
const walkSounds = createWalkSounds(audio);
const bubbleSounds = createBubbleSounds(audio);

let active;
let input;
let currentMap;
let portals;
let budget;
let walker;
let shadersReady = false;
let disposed = false;
const maps = new Map();

const controls = createPortalControls(shell.controlsReset, {
  splatBudget(value) {
    budget = value;
    for (const map of maps.values())
      map.stream.splatBudget =
        map === currentMap ? budget : Math.min(budget, previewBudget);
    active?.requestFrame();
  },
  sound: (on) => audio.setEnabled(on),
});

function getMap(id, foreground = false) {
  if (maps.has(id)) return maps.get(id);
  // Keep both ends of a portal alive through its burst animation.
  const inUse = new Set([currentMap]);
  for (const pair of portals.pairs)
    for (const end of pair.ends) inUse.add(end.map);
  for (const map of maps.values()) {
    if (inUse.has(map)) continue;
    maps.delete(map.id);
    map.dispose();
  }

  const map = openMap(
    id,
    foreground ? budget : Math.min(budget, previewBudget),
    active,
    foreground ? undefined : scene,
  );
  maps.set(id, map);
  budget ??= map.stream.splatBudget;
  controls.initializeDefaults(map.stream);
  map.ready.catch((error) => {
    if (maps.get(id) !== map) return;
    maps.delete(id);
    map.dispose();
    if (currentMap !== map)
      console.warn(`Could not prepare ${map.scan.name} portals`, error);
  });
  return map;
}

function showMap(map) {
  if (currentMap && currentMap !== map) {
    currentMap.splats.removeFromParent();
    currentMap.scene.removeFromParent();
    currentMap.openings.removeFromParent();
    currentMap.stream.setCamera(currentMap.anchor);
    currentMap.stream.deleteCamera(currentMap.viewer);
    currentMap.stream.splatBudget = Math.min(budget, previewBudget);
  }
  currentMap = map;
  map.source.deleteParameter("exitClip");
  scene.background = map.scene.background;
  map.stream.setCamera(map.viewer);
  map.stream.deleteCamera(map.anchor);
  map.stream.splatBudget = budget;
  scene.add(map.splats, map.scene, map.openings);
}

function showMapInfo(map) {
  const { scan, stream } = map;
  const license = scan.license ?? "by";
  credits.innerHTML = `<span><a href="${scan.source}" target="_blank" rel="noreferrer">${scan.name}</a> by <a href="https://superspl.at/user/${scan.author}" target="_blank" rel="noreferrer">${scan.author}</a></span> · <a href="https://creativecommons.org/licenses/${license}/4.0/" target="_blank" rel="noreferrer">CC ${license.toUpperCase()} 4.0</a>`;
  const stats = stream.stats;
  shell.showReady({ name: scan.name, size: 0 }, stats.visibleSplats);
  fileStats.textContent = formatStreamStats(stats);
  active.renderer.domElement.focus();
  active.requestFrame();
}

async function loadScene() {
  const map = getMap("hotel", true);
  showMap(map);
  portals.prepareNext(map);
  fileMeta.hidden = true;
  shell.showLoading({ name: map.scan.name, size: 0 });
  camera.position.copy(map.scan.position);
  camera.position.y += map.scan.eyeHeight;
  camera.lookAt(map.scan.target);
  try {
    await portals.prepare(active.splats);
    shadersReady = true;
    await map.ready;
    if (disposed) return;
    walker = createWalker(camera, map, input, walkSounds);
    showMapInfo(map);
  } catch (error) {
    if (!disposed) {
      currentMap = undefined;
      shell.showError(error);
    }
  }
}

function enter(travel) {
  walker.travel(travel);
  bubbleSounds.cross();
  showMap(travel.to);
  showMapInfo(travel.to);
}

function drawFrame(time = performance.now()) {
  if (!shadersReady || disposed || document.hidden) return;
  const draw = active.canDraw(drawFrame);
  if (draw) active.draw();
  if (shell.stats.update(time, draw) && walker)
    fileStats.textContent = formatStreamStats(currentMap.stream.stats);
}

async function start() {
  const state = await createRenderer(
    "webgpu",
    scene,
    camera,
    () => active?.requestFrame(),
    {
      maxPixelRatio: 1.5,
      cameraControls: false,
      requiredLimits: await getStorageLimits(),
      beforeDraw: () => portals.drawView(currentMap, timer.getElapsed()),
    },
  );
  if (disposed) {
    await state.dispose();
    return;
  }
  active = state;
  active.mount(shell.viewport, shell.toolbar);
  portals = createBubblePortals(active.renderer, camera, getMap);
  input = bindWalkInput(
    active.renderer.domElement,
    document.querySelector("#stick"),
    document.querySelector("#jump"),
    active.requestFrame,
  );
  timer.connect(document);
  active.renderer.setAnimationLoop((time) => {
    timer.update(time);
    if (document.hidden) return;
    if (walker) {
      walker.update(Math.max(0, timer.getDelta()));
      const entered = portals.update(
        timer.getElapsed(),
        currentMap,
        walker.feet,
        input.look.yaw,
      );
      if (entered) enter(entered);
      bubbleSounds.update(timer.getElapsed(), portals.pairs, currentMap);
      active.requestFrame();
    }
    camera.updateMatrixWorld();
    audio.follow(camera);
    if (currentMap)
      syncLodCamera(currentMap.viewer, camera, currentMap.body.metre);
    for (const map of maps.values()) map.stream.update();
    drawFrame(time);
  });
  await loadScene();
}

shell.resetViewButton.addEventListener("click", () => {
  walker?.reset();
  portals.clear();
  active.renderer.domElement.focus();
});
window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  disposed = true;
  timer.dispose();
  portals?.dispose();
  bubbleSounds.dispose();
  audio.dispose();
  for (const map of maps.values()) map.dispose();
  maps.clear();
  input?.dispose();
  shell.stats.dispose();
  active?.dispose();
});
start().catch(shell.showError);
