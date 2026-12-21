import type { GaussianSplatCompatibleRenderer } from "../rendererUtils.js";
import type { WebGLGenerator } from "./AccumulatorGenerator.js";

export declare function watchShaderErrors(
  renderer: GaussianSplatCompatibleRenderer,
  generator: WebGLGenerator,
): { error: Error | null; finish(): void; dispose(): void } | null;
