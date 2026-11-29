import * as THREE from "three";
import type { Splats } from "../data/Splats.js";
import type { SplatFileType } from "../data/defines.js";
import type {
  SplatFileResolver,
  SplatProgressEvent,
} from "../loaders/loadTypes.js";
import type { SplatPostDecodeProgram } from "../loaders/postDecode/program.js";
import type {
  SplatModifier,
  SplatModifierOptions,
  SplatModifierUniforms,
} from "../rendering/SplatModifier.js";
import type { SplatEdit, SplatEdits } from "./SplatEdit.js";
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
  editable?: boolean;
  raycastable?: boolean;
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
export type SplatIntersection = THREE.Intersection<SplatMesh> & {
  /** Current readable index in this mesh's Splats. */
  index: number;
};
/** A scene object backed by a fixed encoded splat source and RGBA edits. */
export declare class SplatMesh extends THREE.Object3D {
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
  /** SH limit fixed at construction; loading a file also caps its stored SH data. */
  get maxSh(): number;
  edits: (SplatEdit | SplatEditBlind)[] | null;
  editable: boolean;
  raycastable: boolean;
  minRaycastOpacity: number;
  sdfEdits: SplatEdits | null;
  onFrame?: SplatMeshOptions["onFrame"];
  version: number;
  sortVersion: number;
  centerVersion: number;
  mappingVersion: number;
  private lastSplats?;
  private lastNumSplats;
  private lastMatrixWorld;
  private hasLastMatrixWorld;
  private lastRecolor;
  private sdfCoordinateOrigin;
  constructor(options?: SplatMeshOptions);
  forEachSplat(
    callback: (
      index: number,
      center: THREE.Vector3,
      scales: THREE.Vector3,
      quaternion: THREE.Quaternion,
      opacity: number,
      color: THREE.Color,
    ) => void,
  ): void;
  readonly workBufferModifier: SplatModifier | null;
  private workBufferModifierChanged;
  setWorkBufferModifier<U extends SplatModifierUniforms>(
    options: SplatModifierOptions<U>,
  ): SplatModifier;
  setWorkBufferModifier(options: null): null;
  setWorkBufferModifier<U extends SplatModifierUniforms>(
    options: SplatModifierOptions<U> | null,
  ): SplatModifier | null;
  dispose(): void;
  /** Copy cached local bounds; false includes scale/rotation and shape at source alpha 0.01. */
  getBoundingBox(centersOnly?: boolean, target?: THREE.Box3): THREE.Box3;
  frameUpdate(
    { time, deltaTime, globalEdits, shrinkResources }: SplatMeshFrameContext,
    callbacks?: boolean,
  ): void;
  /** Edits applying to this mesh, in order, each with its SDF shapes. */
  private collectEditGroups;
  updateVersion({
    sort,
  }?: {
    sort?: boolean;
  }): void;
  updateMappingVersion(): void;
  set needsUpdate(value: boolean);
  raycast(raycaster: THREE.Raycaster, intersects: THREE.Intersection[]): void;
}
