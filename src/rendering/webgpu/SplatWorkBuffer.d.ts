import type * as THREE from "three";
import type {
  ComputeNode,
  StorageArrayTexture,
  WebGPURenderer,
} from "three/webgpu";
import type { SplatAccumulator } from "../SplatAccumulator.js";
import type { SplatModifierProgram } from "../SplatModifierPrograms.js";
import type { Uniforms } from "../uniforms.js";
import { SplatStorage, type getSplatTextureSize } from "./SplatStorage.js";
export declare class SplatWorkBuffer extends SplatStorage {
  readonly writeSeeds: { value: boolean };
  readonly seeds: StorageArrayTexture;
  readonly slots: { uniforms: Uniforms; node: ComputeNode }[];
  constructor(releaseNode: (node: ComputeNode) => void);
  /** The slot of a shader modifier program. */
  modifierSlot(modifier: SplatModifierProgram): {
    uniforms: Uniforms;
    node: ComputeNode;
  };
  setSize(
    size: ReturnType<typeof getSplatTextureSize>,
    needsSeeds: boolean,
  ): void;
  update(
    renderer: WebGPURenderer,
    accumulator: SplatAccumulator,
    views: THREE.Camera[],
    compiledSlots: number,
  ): void;
  compact(
    mapping: SplatAccumulator["mapping"],
    refresh: Set<ComputeNode>,
    resized: boolean,
  ): void;
  dispose(): void;
}
