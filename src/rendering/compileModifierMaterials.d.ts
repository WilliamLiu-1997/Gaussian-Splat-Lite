import type { GaussianSplatCompatibleRenderer } from "./rendererUtils.js";
import type { RenderPass } from "./renderPasses.js";
import type { SplatModifierProgram } from "./SplatModifierPrograms.js";
export declare function compileMaterials(
  renderer: GaussianSplatCompatibleRenderer,
  program: SplatModifierProgram,
  sortPasses?: RenderPass[],
  pickPasses?: RenderPass[],
): Promise<void>;
