import type { ProceduralSplatData } from "./ProceduralSplats.js";

export declare function prepareProceduralInput(
  dataOrWorker: ProceduralSplatData | (() => Worker),
  parameters?: unknown,
): (signal: AbortSignal) => ProceduralSplatData | Promise<ProceduralSplatData>;
