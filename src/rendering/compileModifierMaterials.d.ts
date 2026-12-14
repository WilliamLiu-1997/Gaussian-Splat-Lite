import type { GaussianSplatCompatibleRenderer } from "./rendererUtils.js";
import type { SplatModifierProgram } from "./SplatModifierPrograms.js";
export declare function compileModifierMaterials(
  renderer: GaussianSplatCompatibleRenderer,
  program: SplatModifierProgram,
): Promise<void>;
