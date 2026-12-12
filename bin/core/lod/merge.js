// LOD construction adapted from MIT-licensed code. See THIRD_PARTY_LICENSES.md.
import { Progress } from "../progress.js";
import { IndexArray, PagedArray } from "../storage/PagedArray.js";
import { Cells, Grid } from "./grid.js";
import { Heap, Queue, rank } from "./heap.js";
import { NONE } from "./lookup.js";
import { Similarities } from "./records.js";
import { MISS, ROUND } from "./round.js";
import { hint } from "./task.js";

// Grid cell size and candidate size limit relative to the level (at least 1).
const SEARCH_SCALE = 2;

// A conservative filter of 2-cell blocks. Each new parent can affect queries
// in exactly two blocks per axis. Hash collisions only add a grid check.
// Larger rounds need more slots to avoid collisions, but the filter shares
// the memory budget with the page cache.
const Y_STRIDE = 73856093;
const Z_STRIDE = 19349663;
const MIN_NEAR_BITS = 17;
const MAX_NEAR_BITS = 20;
const blockSlot = (x, y, z) =>
  (x | 0) + Math.imul(y, Y_STRIDE) + Math.imul(z, Z_STRIDE);
const BLOCK_OFFSETS = [0, Y_STRIDE, Z_STRIDE, Y_STRIDE + Z_STRIDE];

class RemovedNodes extends IndexArray {
  has(node) {
    return (this.get(node >>> 5) >>> (node & 31)) & 1;
  }

  add(node) {
    const word = node >>> 5;
    this.page(word, true)[word & this.mask] |= 1 << (node & 31);
  }
}

// Starting with size-sorted leaves, append binary parents in merge order
// until exactly target nodes remain.
export function mergeLevels(splats, pool, target, saveBlends) {
  const initial = splats.length;
  const totalMerges = initial - target;
  const end = initial + totalMerges;
  const mergeCount = new Intl.NumberFormat("en", {
    notation: "compact",
    maximumSignificantDigits: 3,
  });
  const workspace = splats.workspace;
  if (saveBlends) splats.blend = new PagedArray(workspace, Float64Array);
  // Merged splats lie within the leaves' bounds.
  const { bounds, sizes } = splats;
  const removed = new RemovedNodes(workspace);
  const similarities = new Similarities(splats);
  let active = new Heap(workspace);
  let frontier = 0;
  // The similarity terms and weight of a popped splat and of the splat it
  // merges with.
  const query = new Float64Array(14);
  const candidate = new Float64Array(14);
  const keys = new Uint32Array(ROUND);
  // A worker's merged record and its terms.
  const merge = new Float32Array(16);
  const terms13 = new Float32Array(13);
  // Cells receiving new entries in this round, and blocks within their reach.
  const added = new Cells(18);
  const nearBits = Math.max(
    MIN_NEAR_BITS,
    Math.min(MAX_NEAR_BITS, Math.floor(Math.log2(workspace.budget / 4096))),
  );
  const near = new Uint8Array(1 << nearBits);
  // Levels double the size of the splats that initiate merges, from the
  // smallest leaf's. Progress numbers them and shows about how many there
  // are: until all leaves are in and a level spans the scene, which can be
  // one off.
  const first = Math.ceil(Math.log2(Math.max(sizes.get(0), 0.000001)));
  const span = Math.hypot(
    bounds.max[0] - bounds.min[0],
    bounds.max[1] - bounds.min[1],
    bounds.max[2] - bounds.min[2],
  );
  const reach = Math.max(sizes.get(initial - 1), span, 0.000001);
  const levels = Math.max(1, Math.ceil(Math.log2(reach)) - first + 1);
  for (let level = first; ; level++) {
    const step = 2 ** level;
    const searchStep = step * SEARCH_SCALE;
    if (!Number.isFinite(searchStep)) throw new Error("LOD scale overflow");
    const stepKey = rank(-step);
    const name = `LOD level ${level - first + 1}/≈${levels}`;
    const levelStart = splats.length;
    const mergePercent = () =>
      splats.length === end
        ? 100
        : Math.min(99.99, ((splats.length - initial) * 100) / totalMerges);
    const detail = () => {
      const count = splats.length - levelStart;
      const overall = mergePercent();
      return ` | ${mergeCount.format(count)} ${count === 1 ? "merge" : "merges"} | overall ${overall.toFixed(2)}%`;
    };
    const { grid, queue, progress } = Progress.inline(() => {
      // The leaves are sorted by feature, so find this level's range without
      // an extra linear pass just to count its work.
      let low = frontier;
      let high = initial;
      while (low < high) {
        const middle = Math.floor((low + high) / 2);
        if (sizes.get(middle) <= searchStep) low = middle + 1;
        else high = middle;
      }
      const adding = new Progress(`Preparing ${name}`, low - frontier);
      const previous = frontier;
      while (frontier < low) {
        active.push(frontier, -sizes.get(frontier));
        frontier++;
        if ((frontier & 4095) === 0) adding.update(frontier - previous);
      }
      adding.finish();
      const grid = new Grid(similarities, searchStep, bounds, pool);
      grid.build(active, removed, name);
      const queue = new Queue(active, workspace, `Sorting ${name} queue`);
      const progress = new Progress(`Merging ${name}`, queue.length, detail);
      progress.phasePercent = mergePercent;
      return { grid, queue, progress };
    });
    active.dispose();
    const next = new Heap(workspace);
    // Rounds of merges in heap order. Workers search for the candidates of
    // the next popped splats while this thread commits completed chunks.
    // Committing them in order, a search still holds unless its candidate is
    // gone or a merge of the round added a better candidate, and
    // splats that merges add pop as they would one by one.
    while (queue.length && splats.length < end) {
      let limit = ROUND;
      let count = 0;
      while (count < limit && queue.length) {
        const index = queue.pop();
        if (removed.has(index)) continue;
        if (queue.key < stepKey) {
          next.pushKey(index, queue.key);
          continue;
        }
        if (!count)
          limit = grid.prepareRound(queue, stepKey, end - splats.length);
        pool.nodes[count] = index;
        keys[count] = queue.key;
        count++;
      }
      grid.gatherEntries(count);
      // Entries from here on are added by the round; slots stay put while
      // the layout does.
      const start = grid.length;
      const layout = grid.layout;
      const predicting = pool.search(grid, count);
      let ready = predicting ? 0 : count;
      let nearMask = 0;
      if (predicting) {
        const bits = Math.ceil(Math.log2(count * 64));
        nearMask = (1 << Math.max(MIN_NEAR_BITS, Math.min(nearBits, bits))) - 1;
        added.clear();
        near.fill(0, 0, nearMask + 1);
      }
      for (let t = 0; t < count; ) {
        let index;
        let self;
        let key;
        let best = MISS;
        let task = -1;
        if (queue.length && queue.before(keys[t], pool.nodes[t])) {
          index = queue.pop();
          key = queue.key;
          if (removed.has(index)) continue;
          self = grid.entry(index);
        } else {
          if (t === ready) ready = pool.readyThrough(t, count);
          index = pool.nodes[t];
          self = pool.entries[t];
          key = keys[t];
          best = pool.results[t];
          task = t++;
          if (removed.has(index)) continue;
        }
        const offset = task * 14;
        if (best === MISS) grid.read(self, query);
        else if (best !== NONE && grid.isRemoved(best)) {
          copy(pool.queries, offset, query, 14);
          best = MISS;
        } else if (
          grid.length > start &&
          near[
            blockSlot(
              Math.floor(grid.cell(pool.queries[offset], 0) / 2),
              Math.floor(grid.cell(pool.queries[offset + 1], 1) / 2),
              Math.floor(grid.cell(pool.queries[offset + 2], 2) / 2),
            ) & nearMask
          ]
        ) {
          copy(pool.queries, offset, query, 14);
          const metric = pool.metrics[task];
          const better = grid.find(query, self, start, added, metric);
          if (better !== NONE && (best === NONE || grid.metric > metric)) {
            best = better;
            task = -1;
          }
        }
        if (best === MISS) {
          best = grid.find(query, self);
          task = -1;
        }
        if (best === NONE) {
          // Its key in the queue is its feature's.
          next.pushKey(index, key);
          continue;
        }
        const other =
          task < 0 ? grid.read(best, candidate) : pool.partners[task];
        // A search that still holds was merged with the same inputs.
        const merged =
          task < 0
            ? splats.merge(index, other, query, candidate)
            : splats.append(
                index,
                other,
                copy(pool.records, task * 16, merge, 16),
                pool.blends[task * 2],
                pool.blends[task * 2 + 1],
              );
        if (splats.length === end) break;
        removed.add(index);
        removed.add(other);
        grid.remove(self);
        grid.remove(best);
        // Merger already rounds these fields to their stored precision.
        const record = task < 0 ? splats.merged : merge;
        const feature = record[14];
        if (feature > step) next.push(merged, -feature);
        if (feature <= searchStep) {
          const terms =
            task < 0
              ? similarities.terms(record, terms13)
              : copy(pool.terms, task * 13, terms13, 13);
          // The slot of its cell where the search found it.
          const slot =
            task < 0
              ? hint(grid, splats.merged, query, candidate)
              : layout === grid.layout
                ? pool.hints[task]
                : NONE;
          const hash = grid.insert(merged, record[15] * record[3], terms, slot);
          if (predicting && t < count) {
            added.add(hash);
            const { lastX: x, lastY: y, lastZ: z } = grid;
            const first = blockSlot(
              Math.floor((x - 1) / 2),
              Math.floor((y - 1) / 2),
              Math.floor((z - 1) / 2),
            );
            for (const offset of BLOCK_OFFSETS) {
              near[(first + offset) & nearMask] = 1;
              near[(first + offset + 1) & nearMask] = 1;
            }
          }
          if (feature <= step) queue.push(merged, -feature);
        }
      }
      workspace.finishSearch?.();
      // At round boundaries the queue only shrinks: each new merged item
      // replaces at least one popped item. Include those items until drained.
      progress.update(progress.total - queue.length, detail);
    }
    grid.dispose();
    queue.dispose();
    progress.finish(detail);
    active = next;
    if (splats.length === end) break;
  }
  active.dispose();
  removed.dispose();
}

// Copies `count` values of `source` from `from` into `out`, and returns it.
function copy(source, from, out, count) {
  for (let i = 0; i < count; i++) out[i] = source[from + i];
  return out;
}
