import { MathUtils } from "three";
import { RadStreamBatch } from "./RadStreamBatch.js";
import {
  preparationRequestBytes,
  radSelectionResult,
} from "./prepareRadSelection.js";

/** The ready, preparing and displayed cuts share a worker-side selection baseline. */
export class RadDisplay {
  constructor(scheduler) {
    this.scheduler = scheduler;
  }

  get selectionBaselineId() {
    return this.preparation && !this.preparation.cancelled
      ? this.preparation.selectionId
      : (this.current?.selectionId ?? 0);
  }

  queue(selection, pages) {
    if (
      this.ready &&
      !this.current?.transition &&
      !this.selectionPagesReady(selection)
    ) {
      // Finish the waiting cut instead of chasing newly decoded pages forever.
      // Loading still follows the latest result; refresh after publication.
      this.ready.reselect = true;
    } else {
      this.ready = {
        selection,
        pages,
        reselect: false,
      };
    }
  }

  publishPrepared(now, shown) {
    const preparation = this.preparation;
    if (!preparation?.result || this.current?.transition) return false;
    this.preparation = undefined;
    return (
      shown &&
      this.applySelection(
        preparation.result,
        preparation.pools,
        preparation.touchedPages,
        now,
      )
    );
  }

  takeReady() {
    if (
      !this.ready ||
      this.preparation ||
      this.current?.transition ||
      !this.selectionPagesReady(this.ready.selection)
    )
      return;
    const ready = this.ready;
    this.ready = undefined;
    return ready;
  }

  start({ selection, pages }, now) {
    if (!selection.changedChunks.length)
      return this.applySelection(radSelectionResult(selection), [], pages, now);
    void this.prepareSelection(selection, pages);
    return false;
  }

  selectionPagesReady(selection) {
    // Shared and outgoing nodes are already displayed; only changed pages may
    // still be unwritten. Ancestors need not delay publishing the selected cut.
    for (const page of this.scheduler.selectionPages(selection.changedChunks))
      if (page.storage?.phase !== "resident") return false;
    return true;
  }
  /** Snapshot pool selections for these cuts, locating pages by their storage. */
  snapshotPools(sources, pools, locate = (page) => page.storage) {
    const rangesByPool = new Map(pools.map((pool) => [pool, []]));
    for (const cut of sources) {
      const input = this.scheduler.input(cut.source);
      let start = 0;
      for (let i = 0; i < cut.chunkEnds.length; i += 2) {
        const page = input.pages.get(cut.chunkEnds[i]);
        const end = cut.chunkEnds[i + 1];
        const storage = page && locate(page);
        const slot = storage?.slot;
        if (slot === undefined)
          throw new Error("RAD cut references a retired page");
        rangesByPool.get(storage.pool)?.push({
          start,
          end,
          slot,
          chunkIndex: page.index,
          sourceBase: page.base,
          input: input.id,
        });
        start = end;
      }
    }
    return Array.from(rangesByPool, ([pool, ranges]) =>
      pool.storage.snapshotSelection(ranges),
    );
  }
  async prepareSelection(selection, touchedPages) {
    const { scheduler } = this;
    let preparation;
    try {
      const changedPools = new Set();
      for (const page of scheduler.selectionPages(selection.changedChunks)) {
        const pool = page.storage?.pool;
        if (!pool) throw new Error("RAD transition references a retired page");
        changedPools.add(pool);
      }
      const ordered = [...changedPools];
      const pools = this.snapshotPools(selection.sources, ordered);
      preparation = {
        selectionId: selection.selectionId,
        touchedPages,
        // Pin physical slots until the reply, even when cancelled or hidden.
        pages: new Set(scheduler.pools.pages()),
        // Same order as the worker's pool snapshots and results.
        pools: ordered,
        cancelled: false,
        bytes:
          // Reserve both the displayed and post-fade cuts.
          preparationRequestBytes(selection.sources, pools, 2) +
          selection.changedChunks.byteLength,
      };
      this.preparation = preparation;
      const result = await scheduler.loader.prepareSelection({
        selection,
        pools,
      });
      if (this.preparation !== preparation) return;
      if (preparation.cancelled) {
        this.preparation = undefined;
      } else preparation.result = result;
    } catch (error) {
      if (scheduler.disposed || this.preparation !== preparation) return;
      this.preparation = undefined;
      scheduler.lastRequestedRevision = -1;
      if (!preparation?.cancelled) scheduler.stopRefinement(error);
    }
    // A cancelled task releases its pool pins on either success or failure.
    if (preparation?.cancelled)
      scheduler.pools.releaseUnused(performance.now(), true);
    scheduler.changed();
  }
  applySelection(prepared, pools, pages, now) {
    const { selectionId, hasSelectedSplats, fade } = prepared;
    this.commitPools(prepared.pools, pools);
    this.current = {
      // The worker retains the baseline; the main thread only needs its ID.
      selectionId,
      pages,
      transition: fade ? { startedAt: now, pools } : undefined,
    };
    this.scheduler.cancelUnusedLoads();
    if (hasSelectedSplats && !fade) this.scheduler.resolveFirst(this.scheduler);
    return pools.length > 0;
  }
  commitPools(prepared, pools) {
    const { group, inputs } = this.scheduler;
    for (const [index, pool] of pools.entries()) {
      const result = prepared[index];
      pool.storage.commitSelection(result);
      const views = new Map();
      for (const cut of result.cuts) {
        const input = inputs.get(cut.input);
        const batch = pool.views.get(input) ?? this.createView(pool, input);
        batch.commitSelection(cut);
        if (batch.parent !== group) group.add(batch);
        views.set(input, batch);
        pool.views.delete(input);
      }
      for (const batch of pool.views.values()) batch.dispose();
      pool.views = views;
    }
  }

  invalidate() {
    this.ready = undefined;
    // A cancelled preparation still owns its physical slots until the reply.
    if (this.preparation?.result) this.preparation = undefined;
    else if (this.preparation) this.preparation.cancelled = true;
  }

  stop() {
    this.ready = undefined;
    this.preparation = undefined;
  }

  pins(page) {
    return !!(this.ready?.pages.has(page) || this.preparation?.pages.has(page));
  }

  updateFade(now) {
    const { scheduler } = this;
    const displayed = this.current;
    const transition = displayed?.transition;
    if (!displayed || !transition) return false;
    const progress = MathUtils.clamp(
      (now - transition.startedAt) / scheduler.fadeDurationMs,
      0,
      1,
    );
    if (
      progress > 0 &&
      scheduler.group.children.some((batch) => batch.numSplats > 0)
    )
      scheduler.resolveFirst(scheduler);
    let changed = false;
    if (progress === 1) displayed.transition = undefined;
    for (const pool of transition.pools) {
      // A pool released mid-fade has no views left to fade.
      if (!scheduler.pools.has(pool)) continue;
      if (progress === 1) {
        const faded = pool.storage.finishFade();
        for (const [input, batch] of pool.views) {
          changed = batch.finishFade(faded) || changed;
          if (batch.numSplats === 0) {
            batch.dispose();
            pool.views.delete(input);
          }
        }
      } else if (pool.storage.setFadeProgress(progress))
        for (const batch of pool.views.values())
          changed = batch.fadeChanged() || changed;
    }
    return changed;
  }
  /** One input's records in this pool, with its own transform. */
  createView(pool, input) {
    const batch = new RadStreamBatch(
      pool.storage,
      input.numSh,
      pool.storage.indexedSh
        ? this.scheduler.loader.palette(input.id)
        : undefined,
      input.resolveView,
    );
    input.effects.applyTo(batch);
    batch.matrixAutoUpdate = false;
    batch.matrix.copy(input.transform);
    batch.matrixWorldNeedsUpdate = true;
    batch.layers.mask = this.scheduler.group.layers.mask;
    return batch;
  }
  /** File indices of the displayed cut, for rebuilding views after page moves. */
  async snapshotDisplayed() {
    const id = this.current?.selectionId;
    return id ? this.scheduler.loader.snapshotSelection(id) : [];
  }
}
