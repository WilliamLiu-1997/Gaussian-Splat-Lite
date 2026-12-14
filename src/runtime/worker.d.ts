import type { loadProceduralSplats } from "../loaders/loadProceduralSplats.js";
import type {
  loadSplats,
  resolveAsset,
  resolveFile,
} from "../loaders/workerDecode.js";

declare const rpcHandlers: {
  loadSplats: typeof loadSplats;
  loadProceduralSplats: typeof loadProceduralSplats;
  resolveAsset: typeof resolveAsset;
  resolveFile: typeof resolveFile;
};
export type RpcHandlers = typeof rpcHandlers;
export {};
