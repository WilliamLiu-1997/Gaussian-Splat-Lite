import { sort32_centers } from "gaussian-splat-rs";
import { loadProceduralSplats } from "../loaders/loadProceduralSplats.js";
import {
  loadSplats,
  resolveAsset,
  resolveFile,
} from "../loaders/workerDecode.js";
import { copySortData, setSortCenterState } from "./sortCenterState.js";
import { wasmCall } from "./wasmCall.js";
import { startWorker } from "./workerServer.js";
const rpcHandlers = {
  copySortData,
  setSortCenterState,
  sortCenters32,
  loadProceduralSplats,
  loadSplats,
  resolveAsset,
  resolveFile,
};
startWorker(rpcHandlers);
/** Orders the Splats for one viewpoint; returns the active count. */
function sortCenters32({
  numSplats,
  cameraPosition,
  direction,
  radial,
  fastSort,
  frontSort,
  ordering,
}) {
  const activeSplats = wasmCall(() =>
    sort32_centers(
      numSplats,
      ...cameraPosition,
      ...direction,
      radial,
      fastSort,
      frontSort,
      ordering,
    ),
  );
  return { ordering, activeSplats };
}
