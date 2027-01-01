import * as THREE from "three";
import type { SplatFileType } from "../data/defines.js";
import type { DecodedSplatWithSh, Splats } from "../data/Splats.js";
import type {
  SplatFileResolver,
  SplatProgressEvent,
} from "../loaders/loadTypes.js";
import type { SplatPostDecodeProgram } from "../loaders/postDecode/program.js";
import type { SplatModifier } from "../rendering/SplatModifier.js";
import type { SplatModifierStack } from "../rendering/SplatModifierStack.js";
import type {
  SplatParameterValue,
  SplatParameters,
} from "../rendering/SplatParameters.js";
import type { SplatEdit, SplatEditTexture } from "./SplatEdit.js";
import type { SplatEditBlind } from "./SplatEditBlind.js";
export type SplatMeshOptions = {
  url?: string;
  file?: Blob;
  fileBytes?: Uint8Array | ArrayBuffer;
  fileType?: SplatFileType;
  fileName?: string;
  /** Fixed SH limit 0–4 (default 4). Also caps storage when loading a file; existing Splats are unchanged. */
  maxSh?: number;
  /** Load SOG v3 Blind data for SplatEditBlind (default true); false skips its decoding and storage. */
  blindData?: boolean;
  resolveFile?: SplatFileResolver;
  /** Declarative per-splat transform executed in the decode worker. */
  postDecode?: SplatPostDecodeProgram;
  splats?: Splats;
  onProgress?: (event: SplatProgressEvent) => void;
  onLoad?: (mesh: SplatMesh) => Promise<void> | void;
  /** Use additive blending in the default sorted pass. Defaults to false. */
  additiveBlending?: boolean;
  editable?: boolean;
  raycastable?: boolean;
  /** Minimum opacity per Splat for CPU raycasting only. Defaults to 0.1. */
  minRaycastOpacity?: number;
  onFrame?: (context: {
    mesh: SplatMesh;
    time: number;
    deltaTime: number;
  }) => void;
};
export type SplatMeshFrameContext = {
  time: number;
  deltaTime: number;
  globalEdits: (SplatEdit | SplatEditBlind)[];
  /** Compact edit storage during an explicit renderer shrink. */
  shrinkResources?: boolean;
};
export type SplatIntersection = Omit<THREE.Intersection<SplatMesh>, "index"> & {
  /** Model-local attributes at the time of the hit, before display edits. */
  splat: DecodedSplatWithSh & {
    /** Original record index in the hit file or procedural input. */
    index: number;
  };
};
/** A scene object backed by a fixed encoded splat source and RGBA edits. */
export declare class SplatMesh extends THREE.Object3D {
  private readonly initializationController;
  private lastInitialization?;
  private readiness;
  private onLoad?;
  private readonly _maxSh;
  get isInitialized(): boolean;
  get initialized(): Promise<SplatMesh>;
  private followInitialization;
  splats?: Splats;
  numSplats: number;
  recolor: THREE.Color;
  opacity: number;
  /** Add this mesh's color without attenuating the background. */
  additiveBlending: boolean;
  /** SH limit fixed at construction; loading a file also caps its stored SH data. */
  get maxSh(): number;
  edits: (SplatEdit | SplatEditBlind)[] | null;
  editable: boolean;
  raycastable: boolean;
  /** Minimum opacity per Splat for CPU raycasting only. Defaults to 0.1. */
  minRaycastOpacity: number;
  /** @internal Encoded edits for the renderer. */
  editTexture: SplatEditTexture | null;
  onFrame?: SplatMeshOptions["onFrame"];
  version: number;
  sortVersion: number;
  /** @internal Mesh and streaming opacity baked into WebGL render data. */
  fadeVersion: number;
  centerVersion: number;
  mappingVersion: number;
  private lastSplats?;
  private lastNumSplats;
  private lastMatrixWorld;
  private hasLastMatrixWorld;
  private lastAdditiveBlending;
  private lastRecolor;
  private sdfCoordinateOrigin;
  constructor(options?: SplatMeshOptions);
  forEachSplat: Splats["forEachSplat"];
  /** @internal Ordered shader bindings. */
  readonly shaderModifierStack: SplatModifierStack | null;
  /** @internal Stable seed mixed with the physical source index. */
  readonly stochasticSeedBase: number;
  /** Set a modifier uniform for this instance. */
  setParameter(name: string, value: SplatParameterValue): void;
  /** Read the value set on this target, or undefined. */
  getParameter(name: string): SplatParameterValue | undefined;
  /** Remove this target's override for one uniform. */
  deleteParameter(name: string): void;
  /** A copy of this mesh's modifiers, in the order they run. */
  readonly shaderModifiers: SplatModifier[];
  private shaderModifierChanged;
  private setShaderModifierStack;
  /** @internal Apply the owning streaming input's ordered modifiers. */
  setSourceModifiers(
    modifiers: readonly SplatModifier[],
    parameters: SplatParameters,
  ): void;
  /** Replace this mesh's ordered modifiers. Pass [] to clear them. */
  setShaderModifiers(modifiers: readonly SplatModifier[]): void;
  dispose(): void;
  /** Copy cached local bounds; false includes scale/rotation and shape at source alpha 0.01. */
  getBoundingBox(centersOnly?: boolean, target?: THREE.Box3): THREE.Box3;
  frameUpdate(
    { time, deltaTime, globalEdits, shrinkResources }: SplatMeshFrameContext,
    callbacks?: boolean,
  ): void;
  /** Edits applying to this mesh, in order, each with its SDF shapes. */
  private collectEditGroups;
  updateVersion({ sort }?: { sort?: boolean }): void;
  updateMappingVersion(): void;
  /** @internal Record a streaming fade without requesting another depth sort. */
  updateFadeVersion(): void;
  set needsUpdate(value: boolean);
  raycast(raycaster: THREE.Raycaster, intersects: THREE.Intersection[]): void;
}
