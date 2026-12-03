import type * as THREE from "three";
import type { ComputeNode, WebGPURenderer } from "three/webgpu";
import type { SplatAccumulator } from "../SplatAccumulator.js";
import type { SplatModifierProgram } from "../SplatModifierPrograms.js";
import type { Uniforms } from "../uniforms.js";
import type { createProjectionKernel } from "./ProjectionKernel.js";

type Slot = { uniforms: Uniforms; node: ComputeNode };
type Bindings = Omit<
  Parameters<typeof createProjectionKernel>[0],
  "eyeCount" | "modifierProgram"
>;

export declare class ProjectionSlots {
  constructor(
    createBindings: () => Bindings,
    releaseNode: (node: ComputeNode) => void,
  );
  readonly views: Slot[][];
  readonly programs: Map<SplatModifierProgram, Slot[][]>;
  private createPlain;
  prepareStereo(renderer: WebGPURenderer): Promise<void>;
  private modifierSlots;
  private prepareModifierSlots;
  prepareModifierProgram(
    renderer: WebGPURenderer,
    program: SplatModifierProgram,
    eyes: number,
  ): Promise<void>;
  dispatch(
    renderer: WebGPURenderer,
    accumulator: SplatAccumulator,
    cameras: THREE.Camera[],
    pending: ComputeNode[],
  ): void;
  compact(
    refresh: Set<ComputeNode>,
    resized: boolean,
    backend: WebGPURenderer["backend"],
  ): void;
  dispose(): void;
}

export {};
