import type * as THREE from "three";
import type {
  IndirectStorageBufferAttribute,
  WebGPURenderer,
} from "three/webgpu";
import type { SplatPicker } from "../picking/SplatPicker.js";
import type { RenderPass } from "../renderPasses.js";
import type { SplatAccumulator } from "../SplatAccumulator.js";
import type { SplatGeometry } from "../SplatGeometry.js";
import type { SplatModifierProgram } from "../SplatModifierPrograms.js";
import type { TextureLimits } from "../splatLayout.js";
import type { ProjectedVertexData } from "../tsl/SplatMaterial.js";
import type { Uniforms } from "../uniforms.js";
/** Fixed compute graph. Source mappings and storage may change without rebuilding shaders. */
export declare class ProjectedSplats {
  private readonly renderer;
  private readonly uniforms;
  readonly indirect: IndirectStorageBufferAttribute;
  /** Sorting, projection and picking are ready. */
  readonly ready: Promise<void>;
  warmup(base: SplatModifierProgram, pickPasses: RenderPass[]): void;
  error: unknown;
  /**
   * Compact storage and refresh existing bindings without compiling or
   * stopping draws. Reads the Splat count once startup slots have compiled.
   */
  shrinkResources(getAccumulator: () => SplatAccumulator): Promise<void>;
  /** Requests a redraw when eye storage can shrink. */
  onViewsChanged?: () => void;
  readonly limits: TextureLimits;
  private readonly cache;
  private readonly visibleCount;
  private readonly keys;
  private readonly seeds;
  private readonly sorter;
  private readonly slots;
  private initialized;
  compileModifierProgram(
    program: SplatModifierProgram,
    picker: SplatPicker,
  ): Promise<void>;
  private readonly nodes;
  private kernelWork;
  private shrinkViews;
  private readonly onSessionEnd;
  private readonly resetCount;
  private readonly finish;
  private readonly state;
  private readonly matrix;
  private readonly translation;
  private readonly scale;
  private readonly viewPosition;
  private capacity;
  private viewCapacity;
  private disposed;
  private projectedInputs;
  private pendingInputs;
  constructor(renderer: WebGPURenderer, uniforms: Uniforms);
  private createBindings;
  private compact;
  vertexData(camera: THREE.Camera, stochastic: boolean): ProjectedVertexData;
  capacityFor(count: number, shrink: boolean): number;
  private resizeSeeds;
  private resize;
  render(
    accumulator: SplatAccumulator,
    camera: THREE.Camera,
    geometry: SplatGeometry,
    radial: boolean,
    fastSort: boolean,
    poseViews: readonly THREE.Camera[],
  ): boolean;
  /** Projection uniforms for one eye; eye 0 also serves mono draws. */
  private setEye;
  /** Sort from the views' mean pose: the camera, or the WebXR head. */
  private setSortPose;
  dispose(): Promise<void>;
  private disposeResources;
}
