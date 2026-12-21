import { TilesRenderer } from "3d-tiles-renderer/three";
import {
  CesiumIonAuthPlugin,
  ImageOverlayPlugin,
  QuantizedMeshPlugin,
  TileCompressionPlugin,
  TilesFadePlugin,
  XYZTilesOverlay,
} from "3d-tiles-renderer/three/plugins";

import { setGlobeResources } from "./tileQueues.js";

export function createGlobe(renderer) {
  const apiToken = import.meta.env.VITE_CESIUM_ION_TOKEN;
  if (!apiToken)
    throw new Error("Missing VITE_CESIUM_ION_TOKEN for Cesium World Terrain.");

  const globe = new TilesRenderer();
  setGlobeResources(globe);
  globe.registerPlugin(new TilesFadePlugin());
  globe.registerPlugin(new TileCompressionPlugin());
  globe.registerPlugin(
    new CesiumIonAuthPlugin({
      apiToken,
      assetId: "1",
      autoRefreshToken: true,
      assetTypeHandler: (type, tiles) => {
        if (type === "TERRAIN")
          tiles.registerPlugin(
            new QuantizedMeshPlugin({ useRecommendedSettings: false }),
          );
      },
    }),
  );
  const imagery = new XYZTilesOverlay({
    url: "https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    levels: 18,
    tileDimension: 512,
  });
  imagery.downloadQueue = globe.downloadQueue;
  globe.registerPlugin(
    new ImageOverlayPlugin({ renderer, overlays: [imagery] }),
  );
  globe.errorTarget = 4;
  return globe;
}
