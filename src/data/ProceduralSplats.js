import { workerPool } from "../runtime/SplatWorker.js";
import { Splats } from "./Splats.js";
import { prepareProceduralInput } from "./proceduralInput.js";

export class ProceduralSplats extends Splats {
  constructor(dataOrWorker, parameters) {
    super();
    const getInput = prepareProceduralInput(dataOrWorker, parameters);
    this.startInitialization(async (signal) => {
      const input = await getInput(signal);
      return workerPool.withWorker(
        (worker) => worker.call("loadProceduralSplats", input, { signal }),
        true,
        signal,
      );
    });
  }
}
