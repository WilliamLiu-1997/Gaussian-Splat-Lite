import { ImplicitTilingPlugin } from "3d-tiles-renderer/core/plugins";
import { TilesRenderer } from "3d-tiles-renderer/three";
import {
  DebugTilesPlugin,
  TileCompressionPlugin,
  TilesFadePlugin,
} from "3d-tiles-renderer/three/plugins";
import { GaussianSplatPlugin } from "3d-tiles-rendererjs-3dgs-plugin";

export function createTileset() {
  const tiles = new TilesRenderer("/api/blob/JastrebiaGora/tileset.json");
  tiles.lruCache.minSize = Number.POSITIVE_INFINITY;
  tiles.lruCache.maxSize = Number.POSITIVE_INFINITY;
  tiles.lruCache.minBytesSize = 2 ** 30;
  tiles.lruCache.maxBytesSize = 2 * 2 ** 30;

  tiles.registerPlugin(new TilesFadePlugin());
  tiles.registerPlugin(new TileCompressionPlugin());
  tiles.registerPlugin(new DebugTilesPlugin());
  tiles.registerPlugin(new ImplicitTilingPlugin());
  tiles.registerPlugin(new GaussianSplatPlugin());
  return tiles;
}
