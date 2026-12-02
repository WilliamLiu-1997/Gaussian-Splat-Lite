import type * as THREE from "three";
import type { StreamResolutionSource } from "../StreamCameras.js";
import type { StreamSourceEffectSettings } from "../StreamSourceEffects.js";
import type {
  StreamSchedulerEvents,
  StreamSchedulerOptions,
  StreamSplatCallback,
  StreamStats,
} from "../streamOptions.js";
import type { RadStreamSourceOptions } from "./RadStreamLoader.js";
export type RadStreamSchedulerOptions = StreamSchedulerOptions & {
  /** Allowed fractional splat budget overshoot. Default: 0.1; 0 forbids overshoot. */
  splatBudgetTolerance?: number;
  /** Retained CPU byte budget, excluding pending copies and WASM. Defaults to 512 MiB on mobile and 2 GiB on desktop. */
  maxResidentCpuBytes?: number;
  /** Estimated GPU byte budget for resident streaming data. Defaults to 256 MiB on mobile and 1 GiB on desktop. */
  maxResidentGpuBytes?: number;
};
/** An input's settings that can change after creation. */
export type RadStreamSourceSettings = StreamSourceEffectSettings & {
  transform: THREE.Matrix4;
};
export type RadStreamStats = StreamStats & {
  /** Upper bound on resident pages; capacity is reserved in eight-page pools per SH degree. */
  pageBudget: number;
  /** Allocated slots, including currently unused ones. */
  allocatedPages: number;
  /** Unoccupied allocated slots available for reuse. */
  freePages: number;
  /** New GPU storage awaiting initialization, separate from resident statistics. */
  pendingGpuBytes: number;
  lodTimeMs: number;
};
/** Camera-driven RAD tree cuts with crossfades, on-demand pages and cooldown. */
export declare class RadStreamScheduler extends THREE.EventDispatcher<StreamSchedulerEvents> {
  private readonly options;
  readonly group: THREE.Group;
  private readonly uploads;
  readonly firstRenderable: Promise<this>;
  readonly cooldownMs: number;
  readonly fadeDurationMs: number;
  readonly maxConcurrentLoads: number;
  readonly maxResidentCpuBytes: number;
  readonly maxResidentGpuBytes: number;
  private _splatBudget;
  private _lodBehindPenalty;
  private readonly _maxSh;
  private _splatBudgetTolerance;
  private readonly loader;
  private readonly abort;
  private readonly streamCameras;
  private readonly pages;
  private readonly pools;
  private readonly matrix;
  private readonly inputs;
  private nextSourceId;
  private sourceRevision;
  private pageBudget;
  private rootPages;
  private disposed;
  private shown;
  private displayed?;
  private ready?;
  private traversal?;
  private preparation?;
  private wanted;
  private revision;
  private lastRequestedRevision;
  private refinementStopped;
  private lastViewKey;
  private views;
  private lodTimeMs;
  private resolveFirst;
  private rejectFirst;
  /** Creates an empty scheduler. Add inputs with addSource(). */
  constructor(options?: RadStreamSchedulerOptions);
  /** Current source IDs in insertion order, including pending additions. */
  get sourceIds(): readonly number[];
  /** Resolves to a stable ID when metadata is ready; does not wait for rendered data. */
  addSource(options: RadStreamSourceOptions): Promise<number>;
  /** Cancel and release this input immediately. Returns false when absent. */
  removeSource(id: number): boolean;
  /** IDs are never renumbered or reused. */
  getSourceSettings(id: number): RadStreamSourceSettings;
  /** Change an input's transform or effects while keeping its loaded data. */
  setSourceSettings(
    id: number,
    settings: Partial<RadStreamSourceSettings>,
  ): void;
  private input;
  /** Target selected-node budget. Assigning a new value requests LOD selection. */
  get splatBudget(): number;
  set splatBudget(value: number);
  /** Maximum decoded and stored SH degree (0–3), fixed at construction. */
  get maxSh(): number;
  /** Effective distance multiplier directly behind a camera; 1 disables it. */
  get lodBehindPenalty(): number;
  set lodBehindPenalty(value: number);
  /** Allowed fractional budget overshoot; zero forbids overshoot. */
  get splatBudgetTolerance(): number;
  set splatBudgetTolerance(value: number);
  /** Cameras that select detail, in registration order. */
  get cameras(): readonly THREE.Camera[];
  hasCamera(camera: THREE.Camera): boolean;
  /**
   * Select detail for this camera on each update; set its resolution too. For
   * WebXR register renderer.xr.getCamera(): each eye requests detail at its viewport
   * resolution. Returns whether the camera was newly added.
   */
  setCamera(camera: THREE.Camera): boolean;
  /** Stop selecting detail for this camera. Returns whether it was registered. */
  deleteCamera(camera: THREE.Camera): boolean;
  /**
   * Set a registered camera's render size in CSS pixels, without the device
   * pixel ratio. Returns whether the camera is registered.
   */
  setResolution(
    camera: THREE.Camera,
    xOrVec: number | THREE.Vector2,
    y?: number,
  ): boolean;
  /** Set a registered camera's resolution from renderer.getSize(). */
  setResolutionFromRenderer(
    camera: THREE.Camera,
    renderer: StreamResolutionSource,
  ): boolean;
  get stats(): RadStreamStats;
  /** Visit the Splats loaded for display, in each input's own coordinates. */
  forEachSplat(
    callback: StreamSplatCallback,
    options?: { step?: number; sourceId?: number },
  ): void;
  /** Number of Splats forEachSplat() visits with step 1. */
  getNumSplats(sourceId?: number): number;
  private shownBatches;
  /** Group-local root bounds plus selected Gaussian extents; approximate while streaming. */
  getBoundingBox(sourceId?: number): THREE.Box3;
  private initializeSource;
  /** Check the pools required to keep every input root resident. */
  private checkRootBudget;
  private updatePageBudget;
  private checkFirstRenderable;
  /**
   * Call before rendering. Registered cameras share one cut at the greatest
   * detail any of them needs.
   */
  update(): boolean;
  private get selectionBaselineId();
  private requestSelection;
  private selectionPages;
  private selectionPagesReady;
  /** Snapshot pool selections for these cuts, locating pages by their storage. */
  private snapshotPools;
  private prepareSelection;
  private applySelection;
  private commitPools;
  private invalidatePendingSelection;
  private clearSelectionState;
  /** Worker snapshots and waiting cuts pin pages without renewing cooldown. */
  private isPagePinned;
  private cancelUnusedLoads;
  private updateFade;
  private page;
  private pump;
  private loadPage;
  private setInitialBounds;
  /** One input's records in this pool, with its own transform. */
  private createView;
  /** File indices of the displayed cut, for rebuilding views after page moves. */
  private snapshotDisplayed;
  private reservePages;
  private releasePage;
  private isPageRequired;
  private changed;
  private failed;
  private stopRefinement;
  private scheduleRetry;
  private retryDeadlines;
  private readonly retryTimer;
  dispose(): void;
}
