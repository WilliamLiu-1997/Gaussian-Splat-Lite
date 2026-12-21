import { RAD_POOL_PAGE_COUNT } from "../../../data/defines.js";
import { preparationRequestBytes } from "./prepareRadSelection.js";

/**
 * Plan freeing one pool after page reservation fails, including caches, by
 * consolidating pages into pools of the same SH degree. Drop only the oldest
 * unused pages needed to free one pool. Prefer fewer drops, then fewer moves.
 * Moves fill free and dropped slots, pools with the most pages in use first.
 * Reads slots and page use only; the caller releases drops and copies moves.
 */
export function planConsolidation(pools, inUse, canMove) {
  const groups = new Map();
  for (const pool of pools) {
    const numSh = pool.storage.numSh + (pool.storage.indexedSh ? 4 : 0);
    let group = groups.get(numSh);
    if (!group) {
      group = { free: 0, cached: [], pools: [] };
      groups.set(numSh, group);
    }
    const entry = { pool, pages: [], active: 0 };
    for (const page of pool.slots) {
      if (!page) group.free++;
      else {
        entry.pages.push(page);
        if (inUse(page)) entry.active++;
        else group.cached.push(page);
      }
    }
    group.pools.push(entry);
  }
  let best;
  for (const group of groups.values()) {
    // One pool can disappear once its degree has eight free slots in total.
    const needed = Math.max(0, RAD_POOL_PAGE_COUNT - group.free);
    if (group.cached.length < needed) continue;
    const drops = group.cached
      .sort((a, b) => a.lastUsed - b.lastUsed)
      .slice(0, needed);
    const dropped = new Set(drops);
    for (const entry of group.pools)
      entry.kept = entry.pages.filter((page) => !dropped.has(page));
    for (const entry of group.pools) {
      const moves = entry.kept;
      if (
        (moves.length && !canMove) ||
        moves.some(
          (page) => page.storage.phase !== "resident" || page.registration,
        ) ||
        (best &&
          (best.drops.length < drops.length ||
            (best.drops.length === drops.length &&
              best.entry.kept.length <= moves.length)))
      )
        continue;
      best = { group, entry, drops, dropped };
    }
  }
  if (!best) return undefined;
  const { group, entry, drops, dropped } = best;
  // Keep active pages together while retaining every cache not dropped.
  const destinations = group.pools
    .filter(
      (other) => other !== entry && other.kept.length < RAD_POOL_PAGE_COUNT,
    )
    .sort((a, b) => b.active - a.active);
  const pages = [...entry.kept];
  const moves = [];
  const touched = [entry.pool];
  for (const { pool } of destinations) {
    if (!pages.length) break;
    touched.push(pool);
    for (const [slot, page] of pool.slots.entries()) {
      if (page && !dropped.has(page)) continue;
      moves.push({ page: pages.shift(), pool, slot });
      if (!pages.length) break;
    }
  }
  return { drops, from: entry.pool, pools: touched, moves };
}

/** Copy into free slots while the old views remain drawable. */
export class RadPoolMerge {
  constructor(plan, display, views) {
    this.display = display;
    this.from = plan.from;
    this.pools = plan.pools;
    this.moves = new Map(plan.moves.map((move) => [move.page, move]));
    this.cancelled = false;

    // Reserve one chunk/end pair per touched page before the snapshot arrives.
    this.bytes = (display.current?.pages.size ?? 0) * 8;
    for (const batch of views) this.bytes += batch.numSplats * 4;
  }

  request(sources) {
    const pools = this.display.snapshotPools(
      sources,
      this.pools,
      (page) => this.moves.get(page) ?? page.storage,
    );
    this.bytes = preparationRequestBytes(sources, pools, 1);
    return { sources, pools };
  }

  copy() {
    // Keep original slots and views live while copies span multiple uploads.
    for (const move of this.moves.values()) {
      if (move.range?.complete) continue;
      const { page, pool, slot } = move;
      const range = pool.storage.pageTextureRange(slot, move.range?.end);
      if (range.end === range.first) return true;
      pool.storage.copyPageTextures(
        this.from.storage,
        page.storage.slot,
        slot,
        range,
      );
      move.range = range;
      if (!range.complete) return true;
    }
    return this.pools.some((pool) => pool.storage.pendingUploadBytes);
  }

  publish() {
    // Publish locations and views together; preserve chunk caches and page expiry.
    for (const { page, pool, slot } of this.moves.values()) {
      pool.storage.movePageIndex(this.from.storage, page.storage.slot, slot);
      this.from.slots[page.storage.slot] = undefined;
      pool.slots[slot] = page;
      page.storage = { phase: "resident", pool, slot };
    }
    this.display.commitPools(this.result, this.pools);
  }
}
