import type { loadProceduralSplats } from "../loaders/loadProceduralSplats.js";
import type {
  loadSplats,
  resolveAsset,
  resolveFile,
} from "../loaders/workerDecode.js";
import type { copySortData, setSortCenterState } from "./sortCenterState.js";
declare const rpcHandlers: {
  copySortData: typeof copySortData;
  setSortCenterState: typeof setSortCenterState;
  sortCenters32: typeof sortCenters32;
  loadSplats: typeof loadSplats;
  loadProceduralSplats: typeof loadProceduralSplats;
  resolveAsset: typeof resolveAsset;
  resolveFile: typeof resolveFile;
};
export type RpcHandlers = typeof rpcHandlers;
/** Orders the Splats for one viewpoint; returns the active count. */
declare function sortCenters32({
  numSplats,
  cameraPosition,
  direction,
  radial,
  fastSort,
  frontSort,
  ordering,
}: {
  numSplats: number;
  cameraPosition: [number, number, number];
  direction: [number, number, number];
  radial: boolean;
  fastSort: boolean;
  frontSort: boolean;
  ordering: Uint32Array;
}): {
  ordering: Uint32Array<ArrayBufferLike>;
  activeSplats: number;
};
export {};
