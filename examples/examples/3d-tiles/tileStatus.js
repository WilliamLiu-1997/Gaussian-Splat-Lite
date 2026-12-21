import { SplatMesh } from "gaussian-splat-lite";
import { formatStreamStats } from "../../shared/fileMeta.js";

export function createTileStatus(tiles) {
  const output = document.querySelector("#file-stats");
  const models = new Map();
  tiles.addEventListener("load-model", ({ tile, scene }) => {
    const meshes = [];
    scene.traverse((object) => {
      if (object instanceof SplatMesh) meshes.push(object);
    });
    models.set(tile, meshes);
  });
  tiles.addEventListener("dispose-model", ({ tile }) => models.delete(tile));

  return () => {
    let visibleSplats = 0;
    let visibleMeshes = 0;
    let residentCpuBytes = 0;
    let residentGpuBytes = 0;
    for (const [tile, meshes] of models) {
      const visible = tiles.visibleTiles.has(tile);
      for (const mesh of meshes) {
        residentCpuBytes += mesh.splats.getByteLength();
        residentGpuBytes += mesh.splats.getTextureByteLength();
        if (visible) {
          visibleSplats += mesh.numSplats;
          visibleMeshes++;
        }
      }
    }
    output.textContent = formatStreamStats({
      visibleSplats,
      visibleMeshes,
      residentCpuBytes,
      residentGpuBytes,
      loadProgress: tiles.loadProgress,
    });
  };
}
