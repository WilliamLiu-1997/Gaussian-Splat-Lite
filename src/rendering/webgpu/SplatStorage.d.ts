import type * as THREE from "three";
import type { Node, StorageArrayTexture } from "three/webgpu";
type TextureLimits = {
  maxTextureDimension2D: number;
  maxTextureArrayLayers: number;
};
export declare function getSplatTextureSize(
  count: number,
  limits: TextureLimits,
): {
  width: number;
  height: number;
  depth: number;
};
export declare function makeStorageTexture(
  format?: THREE.PixelFormat,
): StorageArrayTexture;
export declare function store(
  texture: StorageArrayTexture,
  coord: Node<"ivec3">,
  value: Node<"uvec4">,
): void;
export declare class SplatStorage {
  readonly textures: StorageArrayTexture[];
  readonly size: THREE.Vector4;
  private readonly dimensions;
  resize(size: ReturnType<typeof getSplatTextureSize>): void;
  coord(index: Node<"uint">): Node<"ivec3">;
  dispose(): void;
}
export {};
