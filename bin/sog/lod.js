import { MergeTree } from "../core/lod/MergeTree.js";
import { sortSplats } from "../core/lod/heap.js";
import { mergeLevels } from "../core/lod/merge.js";
import { Pool } from "../core/lod/pool.js";
import { refresh } from "../core/lod/records.js";
import { Permutation } from "../core/storage/Permutation.js";
import { nextLodCount } from "./lod-config.js";
import { collectBlindValues, collectLevels } from "./lod-levels.js";
import { selectLevels } from "./lod-select.js";
import { Splats } from "./splats.js";

const MAX_HALF = 65504;

function prepareTree(input, tree, pool, attributes) {
  const order = sortSplats(input);
  const permutation = new Permutation(
    input.workspace,
    attributes ? order : order.consumingRange(),
    input.length,
    "Preparing splat order",
  );
  if (!attributes) order.dispose();
  tree.length = input.length;
  tree.bounds = input.box;
  tree.records = permutation.apply(input.records, 16, pool, {
    keep: true,
    label: "Reordering splats",
    visit(records, start, end) {
      const sizes = new Float32Array(records.items / 16);
      for (let base = start; base < end; ) {
        const offset = records.offset(base * 16);
        const count = Math.min(end - base, (records.items - offset) / 16);
        const rows = records.page(base * 16, true);
        for (let i = 0; i < count; i++) {
          const at = offset + i * 16;
          // Only the merge tree needs half-range colors.
          for (let d = 4; d < 7; d++)
            rows[at + d] = Math.max(
              -MAX_HALF,
              Math.min(MAX_HALF, rows[at + d]),
            );
          refresh(rows, at);
          if (
            !Number.isFinite(rows[at + 14]) ||
            !Number.isFinite(rows[at + 15])
          )
            throw new Error("LOD scale overflow");
          sizes[i] = rows[at + 14];
        }
        tree.sizes.write(base, sizes, count);
        base += count;
      }
    },
  });
  permutation.dispose();
  if (attributes) return order;
}

export async function buildLevels(input, rootSplats, factor, density) {
  const { workspace, length, maxSh } = input;
  const targets = [];
  let target = length;
  let total = length;
  while (target > rootSplats) {
    target = nextLodCount(target, factor);
    total += target;
    if (!Number.isSafeInteger(total))
      throw new Error("Combined LOD count exceeds the safe integer limit");
    targets.push(target);
  }
  if (!targets.length) {
    input.sizes?.dispose();
    console.log(`LOD counts: ${length}`);
    return [input];
  }
  if (length > 0x80000000) throw new Error("Input exceeds LOD u32 index limit");

  const levels = targets.map(() => new Splats(workspace, maxSh));
  async function collectTree() {
    const tree = new MergeTree(workspace);
    const pool = new Pool(workspace, length);
    let order;
    try {
      pool.ready();

      // After merging, collection reads attributes before the region split.
      const columns = input.sh.slice(0, maxSh);
      if (input.blindValues) columns.push(input.blindValues);
      workspace.rest([...columns, input.centers]);
      const attributes = columns.length > 0;
      order = prepareTree(input, tree, pool, attributes);
      workspace.rest([...columns, input.centers, input.records]);
      // Every merge down to one splat, for the levels to choose from.
      mergeLevels(tree, pool, 1, attributes);
      const ranges = selectLevels(tree, length, targets, density);
      tree.sizes.dispose();
      if (!attributes) tree.children.dispose();
      workspace.rest([]);
      return collectLevels(input, tree, order, targets, ranges, levels, pool);
    } finally {
      try {
        await pool.close();
      } finally {
        order?.dispose();
        tree.dispose();
      }
    }
  }

  try {
    const refs = await collectTree();
    workspace.settle();
    workspace.expect(0);
    if (refs) collectBlindValues(input, levels, refs);
    console.log(
      `LOD counts: ${[length, ...levels.map((level) => level.length)].join(" → ")}`,
    );
    return [input, ...levels];
  } catch (error) {
    for (const level of levels) level.dispose();
    throw error;
  }
}
