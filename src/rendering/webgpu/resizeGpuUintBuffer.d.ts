import type { StorageBufferAttribute, WebGPUBackend } from "three/webgpu";

export declare function makeBufferRef(
  name: string,
  count?: number,
): { value: StorageBufferAttribute };

export declare function resizeGpuUintBuffer(
  backend: WebGPUBackend,
  attribute: StorageBufferAttribute,
  count: number,
): boolean;
