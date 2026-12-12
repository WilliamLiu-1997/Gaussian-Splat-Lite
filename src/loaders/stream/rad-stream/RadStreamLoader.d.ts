import type { Matrix4 } from "three";
import type { ShPalette } from "../../../data/shPalette.js";
import type { RadSourceOptions } from "../../rad/RadSource.js";
import type {
  RadChunkRange,
  RadHeader,
  RadStreamChunk,
} from "../../rad/radFormat.js";
import type { StreamSourceEffectSettings } from "../StreamSourceEffects.js";
import type { RadSelectionRequest } from "./RadSelectionState.js";
import type {
  RadSelectionPreparation,
  prepareRadMerge,
  prepareRadSelection,
} from "./prepareRadSelection.js";
import type { RadStreamSelection } from "./radFade.js";
import type { RadChunkedCut } from "./radLod.js";

export type RadStreamSourceOptions = Pick<
  RadSourceOptions,
  | "url"
  | "file"
  | "fileBytes"
  | "resolveFile"
  | "manager"
  | "requestHeader"
  | "withCredentials"
> &
  Partial<StreamSourceEffectSettings> & {
    /** Model-to-group transform; identity when omitted. */
    transform?: Matrix4;
    /** Behind-camera distance multiplier; inherits the scheduler's value when omitted. Must be finite and at least 1. */
    lodBehindPenalty?: number;
  };
export type RadStreamSourceMetadata = {
  header: RadHeader & {
    meta: { chunks: (RadChunkRange & { base: number; count: number })[] };
  };
};
/** Separate traversal and display preparation workers, plus bounded page decoders. */
export declare class RadStreamLoader {
  private readonly maxSh;
  private readonly onRegistrationSettled;
  private readonly onWorkerError;
  private readonly sources;
  private readonly palettes;
  private readonly lodWorker;
  private readonly preparationWorker;
  private readonly pool;
  private readonly decoderReady;
  private readonly controller;
  private downloadedBytes;
  readonly pendingRegistrationBytes: number;
  private selectionBytes;
  private preparationBytes;
  constructor(
    maxConcurrentLoads: number,
    maxSh: number,
    onRegistrationSettled: () => void,
    onWorkerError: (error: unknown) => void,
  );
  get stats(): {
    cachedBytes: number;
    downloadedBytes: number;
    peakWasmMemoryBytes: number;
    paletteBytes: number;
    selectionBytes: number;
  };
  /** Reserve each input's source cache and shared SH palette. */
  get residentCpuOverheadBytes(): number;
  /** Reserve each input's shared SH palette texture. */
  get residentGpuOverheadBytes(): number;
  palette(source: number): ShPalette | undefined;
  addSource(
    id: number,
    options: RadStreamSourceOptions,
    signal?: AbortSignal,
  ): Promise<RadStreamSourceMetadata>;
  removeSource(id: number): void;
  private readSource;
  loadChunk(
    sourceId: number,
    index: number,
    signal: AbortSignal,
  ): Promise<{ data: RadStreamChunk; registration: Promise<void> }>;
  private registerChunk;
  getChunkUrl(sourceId: number, index: number): string;
  /** Await a worker reply that is discarded once the loader is disposed. */
  private call;
  /** Request without waiting; a live reply may report retained bytes. */
  private send;
  selectLod(request: RadSelectionRequest): Promise<RadStreamSelection>;
  prepareSelection(
    request: Parameters<typeof prepareRadSelection>[0],
  ): Promise<RadSelectionPreparation>;
  snapshotSelection(id: number): Promise<RadChunkedCut[]>;
  prepareMerge(
    request: Parameters<typeof prepareRadMerge>[0],
  ): Promise<ReturnType<typeof prepareRadMerge>>;
  /** Allocate a fixed eight-page pool off the main thread. */
  allocateStorage(
    numSh: number,
    indexedSh: boolean,
  ): Promise<Uint32Array<ArrayBuffer>[]>;
  releaseChunk(index: number, source: number, generation?: number): void;
  /** Stop loading while the displayed cut still borrows its palettes. */
  stop(): void;
  dispose(): void;
}
