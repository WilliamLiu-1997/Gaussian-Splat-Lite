import type * as THREE from "three";
import type { GaussianSplatCompatibleRenderer } from "../rendererUtils.js";

export declare class SortPass {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  readonly bindings: { value: THREE.Texture | number }[];
  private readonly meshes;
  constructor(
    renderer: GaussianSplatCompatibleRenderer,
    source: string,
    inputs: Record<string, THREE.Texture | number>,
    masks?: boolean,
  );
  draw(
    target: THREE.RenderTarget,
    values: (THREE.Texture | number)[],
    slot?: number,
    layer?: number,
  ): void;
  dispose(): void;
}
