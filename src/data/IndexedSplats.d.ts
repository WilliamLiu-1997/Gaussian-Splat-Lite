import type * as THREE from "three";
import type { GaussianSplatCompatibleRenderer } from "../rendering/rendererUtils.js";
import type { SplatOpacityTable } from "./SplatOpacityTable.js";
import { Splats, type SplatsOptions } from "./Splats.js";
import type {
  ReorderedSplatResult,
  SplatBlindField,
  SplatResult,
} from "./defines.js";
import type { PendingUploads } from "./pendingUploads.js";
import type { ShPalette } from "./shPalette.js";
import type { SortRange } from "./sortBlock.js";
import type {
  ForEachSplatOptions,
  SplatSample,
  decodeSplat,
} from "./unpack.js";

export type IndexRange = SortRange & {
  fileStart: number;
  storageOrder: Uint32Array;
  inputToStorage: Uint32Array;
  bounds: Float32Array;
};
type IndexedSplatsOptions =
  | {
      capacity: number;
      layerSize: number;
      numSh: number;
      blockBits: number;
      packedOpacityGroups?: boolean;
      indexedSh?: boolean;
      palette?: ShPalette;
      blindFields?: SplatBlindField[][];
      /** Internal: attach packed textures after their arrays are ready. */
      deferAllocation?: boolean;
      storage?: never;
    }
  | {
      /** Draw own indices from this source's records, opacity groups and bounds. */
      storage: IndexedSplats;
      palette?: ShPalette;
    };
type DecodedSplat = ReturnType<typeof decodeSplat> & {
  blind?: Record<string, number>;
};
type DecodedSplatWithSh = DecodedSplat & {
  sh: THREE.Color[];
};
/** Fixed packed storage with file-indexed reads over the current selection.
 * Fades affect display only: records returned to picking retain their source opacity. */
export declare abstract class IndexedSplats extends Splats {
  readonly layerSize: number;
  readonly indexedSh: boolean;
  readonly numSh: 0 | 1 | 2 | 3 | 4;
  protected readonly opacities: SplatOpacityTable;
  protected indexMode: 1 | 2;
  protected getSourceIndex(index: number): number;
  private getFileIndexFromSlot;
  protected sourceIndices: Uint32Array<ArrayBuffer>;
  private sourceArrays;
  private sourceCenters;
  private sourceTextures;
  private indexTexture;
  private readonly blockBits;
  private readonly blindLayout;
  private disposed;
  /** Owner's pending-upload queue; written layers wait there for the renderer. */
  uploadQueue?: PendingUploads;
  protected readonly chunks: Map<number, IndexRange>;
  private fileRanges;
  protected storageRanges: IndexRange[];
  private lastRange?;
  /** Accepts ranges in ascending storage order. */
  protected setIndexRanges(ranges: IndexRange[]): void;
  protected storage?: IndexedSplats;
  constructor(options: IndexedSplatsOptions);
  /** Create one packed texture from its array, which may come from a worker. */
  allocateTexture(array: Uint32Array): THREE.DataArrayTexture;
  protected assertLive(): void;
  initialize(options?: SplatsOptions): Promise<this>;
  /** Range-based sources can materialize their visible map lazily. */
  protected ensureIndices(): void;
  /** Reserve packed index words and mark the texture for upload. */
  protected prepareIndexWords(
    count: number,
    maxCapacity?: number,
  ): Uint32Array<ArrayBuffer>;
  /** Copies packed records. Input buffers remain caller-owned for both formats. */
  protected writeRecords(
    start: number,
    fileStart: number,
    data: ReorderedSplatResult,
    allocation: number,
    textures?: { first: number; end: number },
  ): void;
  /** Remaining dirty layers; successful uploads clear them in the renderer. */
  get pendingUploadBytes(): number;
  /** Additional upload bytes for layers in [firstLayer, lastLayer). */
  getUploadBytes(firstLayer: number, lastLayer: number): number;
  /** Allocate empty pool textures and upload written layers before drawing. */
  uploadPending(renderer: GaussianSplatCompatibleRenderer): void;
  protected getStorageIndex(index: number): number | undefined;
  getNumSh(): 0 | 1 | 2 | 3 | 4;
  /** Estimated GPU storage for packed records, render indices and opacity tables. */
  getTextureByteLength(): number;
  getByteLength(): number;
  protected releaseChunk(start: number): void;
  protected copySplatRecords(
    firstTarget: Uint32Array,
    secondTarget: Uint32Array,
    sourceStart: number,
    count: number,
  ): void;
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
  forEachCenter(
    callback: (index: number, x: number, y: number, z: number) => void,
  ): void;
  forEachSplatFrom<S extends SplatSample<ForEachSplatOptions>>(
    callback: (splat: S) => void,
    sample: S,
    step: number,
    start: number,
  ): number;
  takeData(): SplatResult;
  setTextureUniforms(uniforms: Record<string, THREE.IUniform>): void;
  dispose(): void;
}
export {};
