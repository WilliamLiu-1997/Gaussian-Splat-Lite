import type { SplatModifierProgram } from "./SplatModifierPrograms.js";
import type { GaussianSplatCompatibleRenderer } from "./rendererUtils.js";
export declare function compileModifierMaterials(
  renderer: GaussianSplatCompatibleRenderer,
  program: SplatModifierProgram,
): Promise<void>;
