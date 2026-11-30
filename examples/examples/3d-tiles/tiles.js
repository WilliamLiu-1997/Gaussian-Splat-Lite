import { mountGlobeExample } from "../../shared/globe/globeExample.js";
import { createTileStatus } from "./tileStatus.js";
import { createTileset } from "./tileset.js";

mountGlobeExample({
  title: "3D Tiles",
  info: "This example uses 3D Tiles to stream Gaussian splats on a globe.",
  originalSplats: 103_518_942,
  createContent({ resetView, showReady, requestFrame, controlsReset }) {
    const tiles = createTileset();
    tiles.addEventListener("load-root-tileset", resetView);
    tiles.addEventListener("tile-visibility-change", ({ visible }) => {
      if (visible) showReady();
    });
    const detail = document.querySelector("#tile-detail");
    function updateDetail() {
      tiles.errorTarget = 32 * 2 ** (-detail.valueAsNumber / 50);
      requestFrame();
    }
    detail.addEventListener("input", updateDetail);
    controlsReset.addEventListener("click", () => {
      detail.value = detail.defaultValue;
      updateDetail();
    });
    updateDetail();
    return {
      tiles,
      getBoundingSphere: (target) => tiles.getBoundingSphere(target),
      updateStatus: createTileStatus(tiles),
      dispose: () => tiles.dispose(),
    };
  },
});
