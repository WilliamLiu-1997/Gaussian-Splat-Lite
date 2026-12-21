import { loadProceduralSplats } from "../loaders/loadProceduralSplats.js";
import {
  loadSplats,
  resolveAsset,
  resolveFile,
} from "../loaders/workerDecode.js";
import { startWorker } from "./workerServer.js";

const rpcHandlers = {
  loadProceduralSplats,
  loadSplats,
  resolveAsset,
  resolveFile,
};
startWorker(rpcHandlers);
