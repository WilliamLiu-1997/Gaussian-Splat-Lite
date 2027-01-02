import { bed } from "./footprint.js";
import { layoutSplats } from "./layout.js";
import { duckSplats, glassSplats } from "./models.js";

self.onmessage = ({ data: { count, surface, initial } }) => {
  try {
    // Only the still tank geometry crosses the worker boundary. The live
    // velocity and height grids stay with the CPU solver.
    const layout = layoutSplats({ ...surface, bed }, count);
    const glass = initial ? glassSplats() : [];
    const duck = initial ? duckSplats() : null;
    const { centers, scales, colors, quaternions } = layout;
    const buffers = [centers, scales, colors, quaternions];
    if (initial) {
      for (const model of [...glass, duck])
        buffers.push(...Object.values(model));
    }
    self.postMessage(
      { layout, glass, duck },
      buffers.map((array) => array.buffer),
    );
  } catch (error) {
    self.postMessage(error);
  }
};
