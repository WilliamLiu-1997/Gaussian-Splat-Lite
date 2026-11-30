import { Splats } from "./Splats.js";

export type ProceduralSplatData = {
  centers: Float32Array<ArrayBuffer>;
  scales?: Float32Array<ArrayBuffer>;
  colors?: Float32Array<ArrayBuffer>;
  quaternions?: Float32Array<ArrayBuffer>;
  opacities?: Float32Array<ArrayBuffer>;
};

export declare class ProceduralSplats extends Splats {
  constructor(data: ProceduralSplatData);
  /** Generate attributes in a dedicated, one-shot application worker. */
  constructor(createWorker: () => Worker, parameters?: unknown);
}
