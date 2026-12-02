import type * as THREE from "three";
import type { StreamSourceEffectSettings } from "../StreamSourceEffects.js";
import type {
  StreamSchedulerEvents,
  StreamSchedulerOptions,
  StreamSplatCallback,
  StreamStats,
} from "../streamOptions.js";
import type { ChunkStreamSourceOptions } from "./ChunkStreamLoader.js";
import type { LodBudgetMode } from "./lodTree.js";
export type ChunkStreamSchedulerOptions = StreamSchedulerOptions & {
  /** Load SOG v3 Blind data for SplatEditBlind; false skips its decoding and storage with the built-in loader. Defaults to true. */
  blindData?: boolean;
  /** Defaults to "target". "limit" caps detail at the configured distance bands. */
  splatBudgetMode?: LodBudgetMode;
  /** Default base LOD distance in world units; defaults to 100. In "target" mode it only sets inputs' relative detail. Must be finite and positive. */
  lodBaseDistance?: number;
  /** Distance multiplier between LOD levels in both modes; defaults to 2. Must be finite and at least 1. */
  lodMultiplier?: number;
  /** Shrinks oversized regions toward their median size for LOD distance only; defaults to 0. Must be between 0 and 1. */
  lodDistanceShrink?: number;
};
export type ChunkStreamStats = StreamStats & {
  visibleRegions: number;
};
/** An input's settings that can change after creation. */
export type ChunkStreamSourceSettings = StreamSourceEffectSettings &
  Required<Pick<ChunkStreamSourceOptions, "transform" | "environment">> &
  Pick<ChunkStreamSourceOptions, "lodBaseDistance" | "lodMultiplier">;
/** Shared chunk loading, region uploads, fades and source lifecycle. */
export declare abstract class ChunkStreamScheduler extends THREE.EventDispatcher<StreamSchedulerEvents> {
  private readonly format: "sog" | "lcc2";
  readonly group: THREE.Group;
  private readonly uploads;
  /** Waits for data added after construction, or an empty scene after an addition/removal. */
  readonly firstRenderable: Promise<this>;
  readonly cooldownMs: number;
  readonly fadeDurationMs: number;
  readonly maxConcurrentLoads: number;
  private _splatBudget;
  private readonly _maxSh;
  private _splatBudgetMode;
  private _lodBaseDistance;
  private _lodMultiplier;
  private _lodBehindPenalty;
  private _lodDistanceShrink;
  private readonly sources;
  private nextSourceId;
  private sourceLodVersion;
  private readonly options;
  private readonly loader;
  private readonly abort;
  private readonly streamCameras;
  private readonly nodeRanges;
  private view?;
  private lastRequestedKey;
  private selecting;
  private refinementStopped;
  private selection;
  private selectionPending;
  private regionsDirty;
  private releaseAt;
  private chunks;
  /** Chunks with a batch, cached source or in-flight load. */
  private readonly activeChunks;
  private environments;
  private regions;
  private wanted;
  private readonly fades;
  private shown;
  private disposed;
  private resolveFirst;
  private rejectFirst;
  /** Creates an empty scheduler. Add inputs with addSource(). */
  constructor(options: ChunkStreamSchedulerOptions, format: "sog" | "lcc2");
  /** Current source IDs in insertion order, including pending additions. */
  get sourceIds(): readonly number[];
  /** Resolves to a stable source ID when its metadata is ready. Does not wait for rendered data. */
  addSource(options: ChunkStreamSourceOptions): Promise<number>;
  /** Cancel and release this input immediately. Returns false if the ID is absent. */
  removeSource(id: number): boolean;
  /** A source's current settings; IDs are never renumbered or reused. */
  getSourceSettings(id: number): ChunkStreamSourceSettings;
  /** Application-defined JSON from this input's lod-meta.json extras. Throws for unknown IDs. */
  getSceneExtra(id: number): unknown;
  /**
   * Change an input's settings; omitted keys keep their values, and undefined
   * LOD settings follow the scheduler defaults. Loaded data is kept.
   */
  setSourceSettings(
    id: number,
    settings: Partial<ChunkStreamSourceSettings>,
  ): void;
  private source;
  private get hasLods();
  /** Visible-point budget, including the environment. Reassign to reselect LODs. */
  get splatBudget(): number;
  set splatBudget(value: number);
  /** Maximum decoded and stored SH degree (0–4), fixed at construction. */
  get maxSh(): number;
  /** Fill the budget, or limit detail to the configured distance bands. */
  get splatBudgetMode(): LodBudgetMode;
  set splatBudgetMode(value: LodBudgetMode);
  /** Default base LOD distance in world units for inputs without their own. */
  get lodBaseDistance(): number;
  set lodBaseDistance(value: number);
  /** Default distance multiplier between LOD levels, in both budget modes. */
  get lodMultiplier(): number;
  set lodMultiplier(value: number);
  /** Effective distance multiplier directly behind a camera; 1 disables it. */
  get lodBehindPenalty(): number;
  set lodBehindPenalty(value: number);
  /** Fraction of excess region size removed when measuring LOD distance. */
  get lodDistanceShrink(): number;
  set lodDistanceShrink(value: number);
  get stats(): ChunkStreamStats;
  /** Visit the Splats loaded for display, in each input's own coordinates. */
  forEachSplat(
    callback: StreamSplatCallback,
    options?: { step?: number; sourceId?: number },
  ): void;
  /** Number of Splats forEachSplat() visits with step 1. */
  getNumSplats(sourceId?: number): number;
  private shownBatches;
  /** Group-local bounds of inputs whose addSource() metadata is ready. */
  getBoundingBox(sourceId?: number): THREE.Box3;
  private initializeSource;
  /** Environment chunks of the inputs that enable theirs. */
  private updateEnvironments;
  private resolveIfEmpty;
  /** Cameras that select detail, in registration order. */
  get cameras(): readonly THREE.Camera[];
  hasCamera(camera: THREE.Camera): boolean;
  /**
   * Select detail for this camera on each update. Detail follows distance,
   * so it needs no resolution. For WebXR register renderer.xr.getCamera(): it
   * selects the greatest detail needed by any eye. Returns whether the camera was
   * newly added.
   */
  setCamera(camera: THREE.Camera): boolean;
  /** Stop selecting detail for this camera. Returns whether it was registered. */
  deleteCamera(camera: THREE.Camera): boolean;
  /**
   * Call before rendering. Returns whether the displayed data changed. Each
   * region uses the smallest effective distance across registered cameras.
   */
  update(): boolean;
  private requestSelection;
  protected updateRequests(now: number): void;
  /** Regions to load and show, in loading order. */
  protected abstract selectRegions(): unknown[];
  protected abstract setSelection(selection: Uint32Array): void;
  private nodeRange;
  protected abstract isRangeVisible(range: { node: number }): boolean;
  private regionState;
  private applySelection;
  private updateRegionVisibility;
  private attachPendingRegions;
  private queueExtractions;
  private fadeRegion;
  private updateFades;
  private extract;
  private releaseUnused;
  private pump;
  private load;
  private releaseChunkData;
  private pruneChunk;
  private releaseRegion;
  private changed;
  private failed;
  private readonly retryTimer;
  private rejectFirstIfUnavailable;
  private stopRefinement;
  dispose(): void;
}
