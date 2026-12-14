import type * as THREE from "three";
import type {
  IndirectStorageBufferAttribute,
  WebGPURenderer,
} from "three/webgpu";
import type { SplatAccumulator } from "../SplatAccumulator.js";
import type { SplatGeometry } from "../SplatGeometry.js";
import type { SplatModifierProgram } from "../SplatModifierPrograms.js";
import type { TextureLimits } from "../splatLayout.js";
import type { ProjectedVertexData } from "../tsl/SplatMaterial.js";
import type { Uniforms } from "../uniforms.js";
import type { StereoProjection } from "./StereoProjection.js";
/** Fixed compute graph. Source mappings and storage may change without rebuilding shaders. */
export declare class ProjectedSplats {
  private readonly renderer;
  private readonly uniforms;
  readonly indirect: IndirectStorageBufferAttribute;
  /** Common and sorting kernels and all plain mono projection slots are ready to draw. */
  readonly ready: Promise<void>;
  error: unknown;
  /**
   * Compact storage and refresh existing bindings without compiling or
   * stopping draws. Reads the Splat count once startup slots have compiled.
   */
  shrinkResources(getAccumulator: () => SplatAccumulator): Promise<void>;
  readonly stereo: StereoProjection;
  /** Requests a redraw after XR warmup or when eye storage can shrink. */
  onViewsChanged?: () => void;
  readonly limits: TextureLimits;
  private readonly cache;
  private readonly visibleCount;
  private readonly keys;
  private readonly seeds;
  private readonly sorter;
  private readonly slots;
  private initialized;
  compileModifierProgram(program: SplatModifierProgram): Promise<void>;
  private readonly nodes;
  private kernelWork;
  private shrinkViews;
  private queueCompile;
  private readonly onSessionStart;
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
  /** Projection uniforms of the precompiled eyes after the first. */
  private ensureEyeUniforms;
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
  dispose(): void;
  private disposeResources;
}
