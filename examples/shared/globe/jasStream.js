import { RadStreamScheduler } from "gaussian-splat-lite";
import { LoadingManager, Matrix4, Sphere, Vector3 } from "three";
import { formatStreamStats } from "../fileMeta.js";
import { mountGlobeExample } from "./globeExample.js";
import { createStreamControls } from "./streamControls.js";

// JastrebiaGora/tileset.json places Z-up tile coordinates in ECEF.
// All three streams retain the original PLY's camera axes (X, Z, -Y in tile space).
const tileToEarth = new Matrix4().fromArray([
  -0.3413040495790329, 0.9397387818721504, 0.02006408698148661, 0,
  -0.7645842086747104, -0.2899792094823796, 0.5756066763973847, 0,
  0.546738084997032, 0.1811162055516345, 0.8174805113887164, 0,
  3495550.0147091253, 1157584.5662381838, 5190635.893111855, 1,
]);
const sourceToEarth = tileToEarth
  .clone()
  .multiply(new Matrix4().makeRotationX(-Math.PI / 2));
const bounds = new Sphere(
  new Vector3(-525.32959, 9.22626, -220.31688),
  Math.hypot(1969.95947, 163.92564, 899.99939),
).applyMatrix4(tileToEarth);

export function mountJasStream(title, Scheduler, path) {
  mountGlobeExample({
    title,
    info: `This example streams Gaussian splats from ${title === "Streaming SOG" ? "SOG" : title} on a globe.`,
    originalSplats: 106_447_647,
    createContent({
      camera,
      scene,
      renderer,
      controlsReset,
      requestFrame,
      resetView,
      showReady,
      showError,
    }) {
      const output = document.querySelector("#file-stats");
      const isRad = Scheduler === RadStreamScheduler;
      let stream;
      const readOptions = createStreamControls(
        isRad,
        controlsReset,
        (key, value) => {
          if (key === "maxResidentCpuBytes" || key === "maxResidentGpuBytes") {
            // Reset can change both cache limits in the same turn.
            queueMicrotask(() => {
              if (stream && stream[key] !== value) void load().catch(showError);
            });
          } else if (key === "environment") {
            for (const id of stream.sourceIds)
              stream.setSourceSettings(id, { environment: value });
          } else {
            stream[key] = value;
          }
          requestFrame();
        },
      );

      // A redirected manifest resolves its relative assets against the private Blob origin.
      const manager = new LoadingManager();
      manager.setURLModifier((value) => {
        const url = new URL(value, document.baseURI);
        return url.hostname.endsWith(".private.blob.vercel-storage.com")
          ? `/api/blob${url.pathname}`
          : url.href;
      });
      function dispose() {
        if (!stream) return;
        const previous = stream;
        stream = undefined;
        previous.group.removeFromParent();
        previous.dispose();
      }
      async function load() {
        dispose();
        const { environment, ...settings } = readOptions();
        const next = new Scheduler({
          ...settings,
          onChange: requestFrame,
        });
        stream = next;
        next.setCamera(camera);
        next.setResolutionFromRenderer?.(camera, renderer);
        next.group.matrixAutoUpdate = false;
        next.group.matrix.copy(sourceToEarth);
        next.group.updateMatrixWorld(true);
        scene.add(next.group);
        try {
          await next.addSource({
            url: new URL(`/api/blob/${path}`, document.baseURI).href,
            environment,
            manager,
          });
          await next.firstRenderable;
          if (stream === next) showReady();
        } catch (error) {
          if (stream === next) throw error;
        }
      }
      return {
        load() {
          resetView();
          return load();
        },
        getBoundingSphere: (target) => target.copy(bounds),
        resize: () => stream?.setResolutionFromRenderer?.(camera, renderer),
        update: () => stream?.update(),
        updateStatus() {
          output.textContent = formatStreamStats(stream.stats);
        },
        dispose,
      };
    },
  });
}
