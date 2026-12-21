import type * as THREE from "three";
import type {
  SplatFileResolver,
  SplatProgressEvent,
} from "../loaders/loadTypes.js";
import type { SplatPostDecodeProgram } from "../loaders/postDecode/program.js";
import type {
  ReorderedSplatResult,
  SplatBlindField,
  SplatExtra,
  SplatFileType,
  SplatResult,
} from "./defines.js";
import type { RaycastRangeCallback, SplatRaycastQuery } from "./raycast.js";
import type { ShPalette } from "./shPalette.js";
import type {
  ForEachSplatOptions,
  SplatSample,
  decodeSplat,
} from "./unpack.js";

type DecodedSplat = ReturnType<typeof decodeSplat> & {
  /** Decoded SOG v3 fields by name; undefined when no Blind data is loaded. */
  blind?: Record<string, number>;
};
export type DecodedSplatWithSh = DecodedSplat & {
  sh: THREE.Color[];
};
export type SplatPickReader = {
  read(drawIndex: number): { index: number; blind?: Record<string, number> };
};
export type SplatsOptions = {
  url?: string;
  file?: Blob;
  fileBytes?: Uint8Array | ArrayBuffer;
  fileType?: SplatFileType;
  fileName?: string;
  /** Maximum SH degree to decode and store, 0–4. Defaults to 4. */
  maxSh?: number;
  /** Load SOG v3 Blind data for SplatEditBlind; false skips its decoding and storage. Defaults to true. */
  blindData?: boolean;
  /** Resolve external SOG images or RAD chunks by metadata filename. */
  resolveFile?: SplatFileResolver;
  /** Declarative per-splat transform executed in the decode worker. */
  postDecode?: SplatPostDecodeProgram;
  onProgress?: (event: SplatProgressEvent) => void;
};
/** An encoded splat source with two 16-byte texture records per splat. */
export declare class Splats {
  maxSplats: number;
  numSplats: number;
  private splatArrays: [Uint32Array, Uint32Array];
  private fileIndices?;
  private storageOrder?: Uint32Array;
  private inputToStorage?: Uint32Array;
  protected centerOnlyBounds: Float32Array;
  protected bounds: Float32Array;
  private spatialBounds: Float32Array;
  protected splatExtra: SplatExtra;
  protected palette?: ShPalette;
  initialized: Promise<this>;
  isInitialized: boolean;
  needsUpdate: boolean;
  private readonly textureSets;
  protected blindTexture?: THREE.DataArrayTexture;
  protected blindFieldGroups: SplatBlindField[][];
  private loadController?;
  constructor(options?: SplatsOptions);
  initialize(options?: SplatsOptions): Promise<this>;
  private commitState;
  /** @internal Adopt a loader result with precomputed bounds. */
  initializeDecoded(data: ReorderedSplatResult): void;
  protected startInitialization(
    load?: (signal: AbortSignal) => Promise<ReorderedSplatResult>,
  ): Promise<this>;
  dispose(): void;
  private cachedSplatTextures;
  private disposeTextures;
  getNumSplats(): number;
  /** @internal Copy cached local bounds into the target box. */
  getBoundingBox(centersOnly?: boolean, target?: THREE.Box3): THREE.Box3;
  getNumSh(): 0 | 1 | 2 | 3 | 4;
  /** Application-defined JSON from the current SOG file's extras. */
  get extra(): unknown;
  /** Application-defined JSON from the owning scene's lod-meta.json extras. */
  get sceneExtra(): unknown;
  /** SOG v3 field definitions, grouped by their packed texture. */
  get blindFields(): SplatBlindField[][];
  /** @internal Packed SOG application data. */
  getBlindTexture(): THREE.DataArrayTexture | undefined;
  /** Estimated GPU storage for this source's cached textures. */
  getTextureByteLength(): number;
  /** Estimated CPU storage. */
  getByteLength(): number;
  /** @internal Consume owned arrays for transfer to a streaming worker. */
  takeData(): SplatResult;
  protected getStorageIndex(index: number): number | undefined;
  getSplat(index: number): DecodedSplatWithSh | undefined;
  getSplat(
    index: number,
    includeSh: true | undefined,
    includeBlind?: boolean,
  ): DecodedSplatWithSh | undefined;
  getSplat(
    index: number,
    includeSh: false,
    includeBlind?: boolean,
  ): DecodedSplat | undefined;
  getSplat(
    index: number,
    includeSh: boolean | undefined,
    includeBlind?: boolean,
  ): DecodedSplat | undefined;
  /** @internal Consecutive visible records surviving spatial block picking. */
  protected forEachRaycastRange(
    query: SplatRaycastQuery,
    callback: RaycastRangeCallback,
  ): void;
  protected copySplatRecords(
    firstTarget: Uint32Array,
    secondTarget: Uint32Array,
    sourceStart: number,
    count: number,
  ): void;
  /** @internal Convert a draw index to the original file index. */
  protected getFileIndex(drawIndex: number): number;
  /** @internal Retain source attributes until GPU picking completes. */
  protected createPickReader(): SplatPickReader;
  forEachCenter(
    callback: (index: number, x: number, y: number, z: number) => void,
  ): void;
  forEachSplat(callback: (splat: SplatSample) => void): void;
  forEachSplat<const O extends ForEachSplatOptions | undefined>(
    callback: (splat: SplatSample<O>) => void,
    options: O,
  ): void;
  setTextureUniforms(
    uniforms: Record<string, THREE.IUniform>,
    maxTextureHeight?: number,
  ): void;
  private getSplatTextures;
  static emptyTexture: THREE.DataArrayTexture;
}
export {};
