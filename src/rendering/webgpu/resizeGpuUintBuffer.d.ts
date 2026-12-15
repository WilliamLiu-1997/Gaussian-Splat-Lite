import type {
  StorageBufferAttribute,
  StorageBufferNode,
  WebGPUBackend,
} from "three/webgpu";

export declare function makeUintBuffer(
  name: string,
  count?: number,
): StorageBufferAttribute;

export declare function bindBuffer(
  attribute: StorageBufferAttribute,
  name?: string,
): StorageBufferNode<"uint">;

export declare function resizeGpuUintBuffer(
  backend: WebGPUBackend,
  attribute: StorageBufferAttribute,
  count: number,
): boolean;
