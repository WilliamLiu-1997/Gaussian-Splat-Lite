import type { RenderTarget } from "three";
import type { QuadMesh, WebGPURenderer } from "three/webgpu";
export declare function compileFallbackMaterial(
  renderer: WebGPURenderer,
  quad: QuadMesh,
  target: RenderTarget,
): Promise<void>;
