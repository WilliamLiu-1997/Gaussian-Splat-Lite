import type { GaussianSplatCompatibleRenderer } from "./rendererUtils.js";
import type { SplatModifierProgram } from "./SplatModifierPrograms.js";
import type { RadixSort } from "./webgl/RadixSort.js";
export declare function compileMaterials(
  renderer: GaussianSplatCompatibleRenderer,
  program: SplatModifierProgram,
  sorter?: RadixSort,
): Promise<void>;
