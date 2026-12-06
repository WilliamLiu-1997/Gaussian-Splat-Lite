import { GaussianSplatRenderer, SogStreamScheduler } from "gaussian-splat-lite";
import { Color, Group, PerspectiveCamera, Scene } from "three";
import { blobManager } from "../../shared/stream/blobManager.js";
import { loadVoxelCollision } from "../collision/voxelCollision.js";
import { createWalkable } from "../navigation/walkable.js";
import { exitClip } from "../portals/exitClip.js";
import { preparePortalModifiers } from "../portals/portalModifiers.js";
import { walkerBody } from "../walk/walker.js";
import { scans } from "./scans.js";

// Splat budget of a scan only seen through a portal.
export const previewBudget = 400_000;

/**
 * Opens a scan: streams its SOG LOD into its own scene and loads its collision grid.
 * `ready` resolves once the scan can be drawn and walked on (`collision`, `walkable`).
 * The scan is clipped by the portal exit while it is drawn as a preview.
 */
export function openMap(id, splatBudget, active, loadingScene) {
  const scan = scans[id];
  const body = walkerBody(scan.eyeHeight);
  const scene = new Scene();
  scene.background = new Color(scan.background);
  const anchor = new PerspectiveCamera(70, 1, 0.025, 2000);
  anchor.position.copy(scan.position);
  anchor.position.y += scan.eyeHeight;
  anchor.lookAt(scan.target);

  const stream = new SogStreamScheduler({
    splatBudget,
    splatBudgetMode: "limit",
    lodMultiplier: 1.5,
    lodBehindPenalty: 10,
    blindData: false,
    onChange: active.requestFrame,
  });
  // v1.1 collision voxels are Y-up, with both SOG X and Y reversed.
  stream.group.rotation.z = Math.PI;
  scene.add(stream.group);
  stream.setCamera(anchor);

  const controller = new AbortController();
  const url = new URL(
    `/api/blob/${scan.directory}/lod-meta.json`,
    location.href,
  );
  const source = stream.getSource(
    stream.addSource({ url: url.href, manager: blobManager }),
  );
  source.setShaderModifiers([exitClip]);
  async function loadCollision() {
    await source.initialized;
    const path = source.getSceneExtra()?.collision?.voxel;
    if (!path) throw new Error("Scene is missing extras.collision.voxel");
    return loadVoxelCollision(new URL(path, url), controller.signal);
  }

  // WebGL keeps the sorted destination ready as the preview becomes the main view.
  const ownsSplats = loadingScene && active.backend === "webgl-fallback";
  const splats = ownsSplats
    ? new GaussianSplatRenderer({
        renderer: active.renderer,
        onDirty: active.requestFrame,
      })
    : active.splats;
  const map = {
    id,
    scan,
    body,
    scene,
    splats,
    openings: new Group(),
    stream,
    source,
    anchor,
    viewer: anchor.clone(),
    ready: Promise.all([
      loadCollision(),
      stream.firstRenderable,
      ownsSplats && preparePortalModifiers(splats),
    ]).then(async ([collision]) => {
      controller.signal.throwIfAborted();
      if (loadingScene) {
        scene.removeFromParent();
        anchor.layers.set(0);
        stream.group.layers.set(0);
        stream.update();
      }
      if (ownsSplats) await splats.update({ scene, camera: anchor });
      controller.signal.throwIfAborted();
      map.collision = collision;
      map.walkable = createWalkable(collision, body);
    }),
    dispose() {
      controller.abort();
      if (ownsSplats) {
        splats.removeFromParent();
        splats.dispose();
      }
      scene.removeFromParent();
      map.openings.removeFromParent();
      stream.dispose();
    },
  };
  if (loadingScene) {
    // The active renderer must visit the stream to upload its SH palette before
    // firstRenderable can resolve. Its camera doesn't draw this layer.
    anchor.layers.set(1);
    stream.group.layers.set(1);
    loadingScene.add(scene);
  }
  return map;
}
