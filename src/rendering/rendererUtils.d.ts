import type * as THREE from "three";
import type { WebGPURenderer } from "three/webgpu";

export type GaussianSplatCompatibleRenderer =
  | THREE.WebGLRenderer
  | WebGPURenderer;
export declare function isWebGPURenderer(
  renderer: GaussianSplatCompatibleRenderer,
): renderer is WebGPURenderer;
export declare function usesNativeWebGPU(
  renderer: GaussianSplatCompatibleRenderer,
): boolean;
export declare function getRenderFrame(
  renderer: GaussianSplatCompatibleRenderer,
): number;
export declare function isXRRenderTarget(
  renderTarget: THREE.RenderTarget | null,
): boolean;
export declare function assertSupportedRenderer(
  renderer: GaussianSplatCompatibleRenderer,
): void;
export {};
