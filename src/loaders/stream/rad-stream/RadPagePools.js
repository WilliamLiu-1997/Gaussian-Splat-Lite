import { RadPagedSplats } from "../../../data/RadPagedSplats.js";
import { RAD_PAGE_SIZE, RAD_POOL_PAGE_COUNT } from "../../../data/defines.js";
import { getSplatTextureBytes } from "../../../data/splatData.js";
import { RadPoolMerge, planConsolidation } from "./RadPoolMerge.js";
import { radPageCosts, radPoolBytes } from "./radLod.js";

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
export class RadPagePools {
  constructor(scheduler) {
    this.scheduler = scheduler;
    this.pools = new Set();
  }
  [Symbol.iterator]() {
    return this.pools.values();
  }
  has(pool) {
    return this.pools.has(pool);
  }
  /** Pool work pauses reservation, expiry and consolidation. */
  get busy() {
    return !!(this.allocation || this.merge);
  }
  /** New inputs can increase CPU overhead without allocating another pool. */
  get overBudget() {
    const { loader, maxResidentCpuBytes, maxResidentGpuBytes } = this.scheduler;
    let cpu = loader.residentCpuOverheadBytes;
    let gpu = loader.residentGpuOverheadBytes;
    for (const pool of this.pools) {
      cpu += pool.residentBytes.cpu;
      gpu += pool.residentBytes.gpu;
    }
    return cpu > maxResidentCpuBytes || gpu > maxResidentGpuBytes;
  }
  /** Storage being allocated or moved, outside the resident statistics. */
  get pendingBytes() {
    return (
      (this.allocation?.bytes ?? 0) +
      (this.allocation?.storage?.getByteLength() ?? 0) +
      (this.merge?.bytes ?? 0)
    );
  }
  get pendingGpuBytes() {
    return this.allocation?.storage?.getTextureByteLength() ?? 0;
  }
  /** Every page holding a slot, written or awaiting its write. */
  *pages() {
    for (const pool of this.pools)
      for (const page of pool.slots) if (page) yield page;
  }
  /** Every input's views, one per pool that holds its records. */
  *views() {
    for (const pool of this.pools) yield* pool.views.values();
  }
  /** One input's views. */
  *viewsOf(input) {
    for (const pool of this.pools) {
      const batch = pool.views.get(input);
      if (batch) yield batch;
    }
  }
  /** Dispose one input's views; the scheduler releases its pages. */
  removeViews(input) {
    for (const pool of this.pools) {
      pool.views.get(input)?.dispose();
      pool.views.delete(input);
    }
  }
  /** Remove every displayed cut. Returns whether any view drew Splats. */
  clearViews() {
    let changed = false;
    for (const pool of this.pools) {
      pool.storage.clearSelection();
      for (const batch of pool.views.values()) {
        changed = batch.numSplats > 0 || changed;
        batch.dispose();
      }
      pool.views.clear();
    }
    return changed;
  }
  /** Pages of merging pools stay until the moves publish or cancel. */
  isMerging(page) {
    return !!this.merge?.pools.includes(page.storage?.pool);
  }
  inUse(page) {
    return (
      this.scheduler.isPageRequired(page) || this.scheduler.isPagePinned(page)
    );
  }
  /**
   * Give a decoded page a free slot in the pool with the most pages in use,
   * otherwise allocate a pool within the resident budgets or take the slot of
   * the least recently used page not in use. Returns whether the page has a slot.
   */
  reserve(page) {
    const { loader, maxResidentCpuBytes, maxResidentGpuBytes } = this.scheduler;
    const { input } = page;
    const { numSh, indexedSh, costs } = input;
    let cpu = loader.residentCpuOverheadBytes;
    let gpu = loader.residentGpuOverheadBytes;
    let oldest;
    let available;
    let mostActive = -1;
    for (const pool of this.pools) {
      cpu += pool.residentBytes.cpu;
      gpu += pool.residentBytes.gpu;
      if (pool.storage.numSh !== numSh || pool.storage.indexedSh !== indexedSh)
        continue;

      let active = 0;
      let free;
      for (let slot = 0; slot < pool.slots.length; slot++) {
        const other = pool.slots[slot];
        if (!other) free ??= slot;
        else if (this.inUse(other)) active++;
        else if (!oldest || other.lastUsed < oldest.lastUsed) oldest = other;
      }
      if (free !== undefined && active > mostActive) {
        available = { pool, slot: free };
        mostActive = active;
      }
    }
    if (!available) {
      const bytes = radPoolBytes(costs);
      if (
        cpu + bytes.cpu <= maxResidentCpuBytes &&
        gpu + bytes.gpu <= maxResidentGpuBytes
      ) {
        void this.allocate(numSh, indexedSh);
        return false;
      }
      if (!oldest) return false;
      const { pool, slot } = oldest.storage;
      this.release(oldest);
      available = { pool, slot };
    }
    const { pool, slot } = available;
    pool.slots[slot] = page;
    page.storage.pool = pool;
    page.storage.slot = slot;
    return true;
  }
  async allocate(numSh, indexedSh) {
    const { scheduler } = this;
    const allocation = {
      bytes: getSplatTextureBytes(
        RAD_POOL_PAGE_COUNT * RAD_PAGE_SIZE,
        numSh,
        indexedSh,
      ),
      cancelled: false,
    };
    this.allocation = allocation;
    try {
      const arrays = await scheduler.loader.allocateStorage(numSh, indexedSh);
      if (allocation.cancelled) return;
      const storage = new RadPagedSplats({
        numSh,
        indexedSh,
        deferAllocation: true,
      });
      storage.uploadQueue = scheduler.uploads;
      allocation.storage = storage;
      allocation.arrays = arrays;
    } catch (error) {
      if (!allocation.cancelled) scheduler.stopRefinement(error);
    } finally {
      if (allocation.cancelled) {
        this.allocation = undefined;
        this.releaseEmpty();
      }
      scheduler.changed();
    }
  }
  /** Write decoded pages to their slots in this order while uploads allow. */
  write(pages) {
    // Allocation leaves reserved slots intact. Merging can move them.
    if (this.merge) return false;

    const { loader, uploads } = this.scheduler;
    let changed = false;
    for (const page of pages) {
      const storage = page.storage;
      if (storage?.phase !== "decoded" || storage.slot === undefined) continue;
      const palette = loader.palette(page.input.id);
      if (palette && !palette.prepareUpload(uploads)) {
        changed = true;
        continue;
      }
      const { pool, slot } = storage;
      const range = pool.storage.pageTextureRange(slot, storage.nextTexture);
      if (range.end === range.first) break;
      pool.storage.writePage(slot, page.base, storage.data, range);
      if (!range.complete) {
        storage.nextTexture = range.end;
        return true;
      }
      page.storage = { phase: "resident", pool, slot };
      page.expiresAt = undefined;
      changed = true;
    }
    return changed;
  }
  /** Drop a page's records; moves involving its pool are cancelled. */
  release(page) {
    const storage = page.storage;
    const slot = storage?.slot;
    if (slot !== undefined) {
      if (this.merge?.pools.includes(storage.pool)) this.cancel();
      storage.pool.slots[slot] = undefined;
      storage.pool.storage.releasePage(slot);
    }
    page.storage = undefined;
    page.expiresAt = undefined;
    this.scheduler.pageReleased(page);
  }
  /**
   * Release pages unused for a cooldown, then empty pools. Required pages
   * restart theirs; a traversal snapshot delays release without renewing
   * unused pages.
   */
  releaseUnused(now, allowRelease) {
    if (this.busy) return false;
    const { scheduler } = this;
    let changed = false;
    for (const page of this.pages()) {
      if (scheduler.isPageRequired(page)) {
        page.expiresAt = undefined;
        continue;
      }
      page.expiresAt ??= now + scheduler.cooldownMs;
      if (!allowRelease || now < page.expiresAt || scheduler.isPagePinned(page))
        continue;
      this.release(page);
      changed = true;
    }
    changed = this.releaseEmpty() || changed;
    // Budget pressure cannot wait for a stable camera revision. Consolidation
    // still protects the displayed cut, wanted pages and worker snapshots.
    if (this.overBudget) changed = this.consolidate() || changed;
    return changed;
  }
  /**
   * Free a pool after reservation fails or CPU overhead grows. Wait for pool
   * work and selection snapshots; fades permit drops but not moves. Copies
   * advance within the upload budget and publish without renewing cache expiry.
   */
  consolidate() {
    const { scheduler } = this;
    if (this.busy || !scheduler.canConsolidate) return false;
    // Releasing an empty pool frees capacity without copying.
    if (this.releaseEmpty()) return true;
    const plan = planConsolidation(
      this.pools,
      (page) => this.inUse(page),
      !scheduler.display.current?.transition,
    );
    if (!plan) return false;
    for (const page of plan.drops) this.release(page);
    if (!plan.moves.length) return this.releaseEmpty();
    this.merge = new RadPoolMerge(plan, scheduler.display, this.views());
    void this.prepareMerge(this.merge);
    return true;
  }
  /** Prepare the displayed cut for the affected pools as if moves were published. */
  async prepareMerge(merge) {
    const { scheduler } = this;
    try {
      const sources = await scheduler.display.snapshotDisplayed();
      if (merge.cancelled) return;
      merge.result = await scheduler.loader.prepareMerge(
        merge.request(sources),
      );
    } catch (error) {
      if (!merge.cancelled) scheduler.stopRefinement(error);
    } finally {
      if (merge.cancelled) {
        this.merge = undefined;
        // The last input may be gone, so update() need not run cleanup again.
        this.releaseEmpty();
      }
      scheduler.changed();
    }
  }
  /**
   * Advance page copies and finish pool work once its uploads drain. Returns
   * whether it needs rendered frames; worker replies request their own.
   */
  update() {
    let frames = false;
    if (this.allocation) frames = this.updateAllocation() || frames;
    if (this.merge) frames = this.updateMerge() || frames;
    return frames;
  }
  updateAllocation() {
    const { uploads } = this.scheduler;
    const allocation = this.allocation;
    const { storage, arrays } = allocation;
    if (!arrays) return false;
    // Publish the pool after the renderer has allocated its texture storage.
    if (uploads.has(storage)) return true;
    if (arrays.length) {
      for (const array of arrays) {
        const texture = storage.packed.allocateTexture(array);
        allocation.bytes -= array.byteLength;
        texture.source.dataReady = false;
        texture.needsUpdate = true;
      }
      arrays.length = 0;
      uploads.add(storage);
      return true;
    }
    this.pools.add({
      storage,
      residentBytes: radPoolBytes(
        radPageCosts(storage.numSh, storage.indexedSh),
      ),
      slots: new Array(RAD_POOL_PAGE_COUNT).fill(undefined),
      views: new Map(),
    });
    this.allocation = undefined;
    return true;
  }
  updateMerge() {
    const merge = this.merge;
    if (merge.cancelled) return false;
    try {
      if (merge.copy()) return true;
    } catch (error) {
      this.scheduler.stopRefinement(error);
      return false;
    }
    if (!merge.result) return false;
    merge.publish();
    this.merge = undefined;
    this.releaseEmpty();
    return true;
  }
  cancel() {
    const allocation = this.allocation;
    if (allocation) {
      allocation.cancelled = true;
      allocation.storage?.dispose();
      // An in-flight allocator stays charged until its worker replies.
      if (allocation.arrays) this.allocation = undefined;
    }
    const merge = this.merge;
    if (merge) {
      merge.cancelled = true;
      if (merge.result) this.merge = undefined;
    }
  }
  releaseEmpty() {
    let changed = false;
    for (const pool of this.pools) {
      // Even an empty snapshot keeps its storage until the worker reply is handled.
      if (
        pool.slots.some(Boolean) ||
        this.scheduler.display.preparation?.pools.includes(pool) ||
        this.merge?.pools.includes(pool)
      )
        continue;
      this.disposePool(pool);
      changed = true;
    }
    return changed;
  }
  disposePool(pool) {
    for (const batch of pool.views.values()) batch.dispose();
    pool.storage.dispose();
    this.pools.delete(pool);
  }
  dispose() {
    for (const pool of this.pools) this.disposePool(pool);
  }
}
