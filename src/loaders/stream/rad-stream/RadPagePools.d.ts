import type { RadPagedSplats } from "../../../data/RadPagedSplats.js";
import type { ReorderedSplatResult } from "../../../data/defines.js";
import type { RadStreamBatch } from "./RadStreamBatch.js";
import type { RadStreamScheduler } from "./RadStreamScheduler.js";

/** A page's records: decoded and awaiting a slot, or written to one. */
export type RadPage = {
  readonly index: number;
  readonly input: {
    readonly id: number;
    readonly numSh: number;
    readonly indexedSh: boolean;
    readonly costs: { readonly cpu: number; readonly gpu: number };
  };
  lastUsed: number;
  expiresAt?: number;
  registration?: Promise<void>;
  storage?: {
    phase: "decoded" | "resident";
    data?: ReorderedSplatResult;
    nextTexture?: number;
    pool?: RadPagePool;
    slot?: number;
  };
};
/** One pool's storage, its slots and the views drawn from it, one per input. */
export type RadPagePool = {
  readonly storage: RadPagedSplats;
  /** Resident bytes charged for all eight slots. */
  readonly residentBytes: { readonly cpu: number; readonly gpu: number };
  readonly slots: (RadPage | undefined)[];
  views: Map<unknown, RadStreamBatch>;
};
/**
 * Eight-slot RAD page pools, one SH degree each, and the rules for where pages
 * live: decoded pages favor free slots in pools with the most pages in use,
 * then a new pool within the resident budgets, or the slot of the least
 * recently used page not in use.
 * Unused pages expire after a cooldown, and empty pools are released.
 * Allocation failures and increased codebook overhead can consolidate pools
 * of the same degree. The scheduler marks pages in use. RadDisplay commits
 * the new views when all destination slots are ready.
 */
export declare class RadPagePools {
  private readonly scheduler;
  private readonly pools;
  private allocation?;
  private merge?;
  constructor(scheduler: RadStreamScheduler);
  [Symbol.iterator](): IterableIterator<RadPagePool>;
  has(pool: RadPagePool): boolean;
  /** Pool work pauses reservation, expiry and consolidation. */
  get busy(): boolean;
  /** New inputs can increase CPU overhead without allocating another pool. */
  get overBudget(): boolean;
  /** Storage being allocated or moved, outside the resident statistics. */
  get pendingBytes(): number;
  get pendingGpuBytes(): number;
  /** Every page holding a slot, written or awaiting its write. */
  pages(): Generator<RadPage, void, unknown>;
  /** Every input's views, one per pool that holds its records. */
  views(): Generator<RadStreamBatch, void, unknown>;
  /** One input's views. */
  viewsOf(input: unknown): Generator<RadStreamBatch, void, unknown>;
  /** Dispose one input's views; the scheduler releases its pages. */
  removeViews(input: unknown): void;
  /** Remove every displayed cut. Returns whether any view drew Splats. */
  clearViews(): boolean;
  /** Pages of merging pools stay until the moves publish or cancel. */
  isMerging(page: RadPage): boolean;
  private inUse;
  /**
   * Give a decoded page a free slot in the pool with the most pages in use,
   * otherwise allocate a pool within the resident budgets or take the slot of
   * the least recently used page not in use. Returns whether the page has a slot.
   */
  reserve(page: RadPage): boolean;
  private allocate;
  /** Write decoded pages to their slots in this order while uploads allow. */
  write(pages: Iterable<RadPage>): boolean;
  /** Drop a page's records; moves involving its pool are cancelled. */
  release(page: RadPage): void;
  /**
   * Release pages unused for a cooldown, then empty pools. Required pages
   * restart theirs; a traversal snapshot delays release without renewing
   * unused pages.
   */
  releaseUnused(now: number, allowRelease: boolean): boolean;
  /**
   * Free a pool after reservation fails or CPU overhead grows. Wait for pool
   * work and selection snapshots; fades permit drops but not moves. Copies
   * advance within the upload budget and publish without renewing cache expiry.
   */
  consolidate(): boolean;
  /** Prepare the displayed cut for the affected pools as if moves were published. */
  private prepareMerge;
  /**
   * Advance page copies and finish pool work once its uploads drain. Returns
   * whether it needs rendered frames; worker replies request their own.
   */
  update(): boolean;
  private updateAllocation;
  private updateMerge;
  cancel(): void;
  releaseEmpty(): boolean;
  private disposePool;
  dispose(): void;
}
export {};
