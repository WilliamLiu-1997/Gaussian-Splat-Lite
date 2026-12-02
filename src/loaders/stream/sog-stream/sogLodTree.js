import { Box3 } from "three";
import { packLodTree } from "../chunk-stream/lodTree.js";

const NODE_SPLATS = 4096;

/** Promote contiguous ranges to spatial ancestors, as in PlayCanvas's SOG LOD tree. */
export function buildSogLodTree(manifest) {
  const { lodLevels, files } = manifest;
  const read = (node) => {
    const ranges = Array(lodLevels);
    const children = node.children?.map(read) ?? [];
    const bound = children.length ? new Box3() : node.bound;
    if (node.lods) {
      for (const range of node.lods) ranges[range.level] = range;
    } else {
      for (const child of children) bound.union(child.bound);
      // The manifest gives interior nodes exactly two children.
      const [left, right] = children;
      for (let level = 0; level < lodLevels; level++) {
        let first = left.ranges[level];
        let second = right.ranges[level];
        if (!first || (second && second.offset < first.offset))
          [first, second] = [second, first];
        if (!first) continue;
        const joined =
          !second ||
          (second.file === first.file &&
            second.offset === first.offset + first.count);
        ranges[level] = {
          file: joined ? first.file : -1,
          offset: first.offset,
          count: first.count + (second?.count ?? 0),
        };
      }
    }
    let finest = lodLevels;
    for (let level = lodLevels - 1; level >= 0; level--) {
      const range = ranges[level];
      if (range && (range.count > NODE_SPLATS || range.file < 0)) break;
      finest = level;
    }
    return { bound, ranges, children, finest };
  };
  const root = read(manifest.tree);
  const nodes = [];
  const emit = (entry, coarsest, parent) => {
    if (coarsest < 0) return [];
    const finest = entry.children.length
      ? Math.min(entry.finest, coarsest + 1)
      : 0;
    const roots = [];
    let last = parent;
    for (let level = coarsest; level >= finest; level--) {
      const range = entry.ranges[level];
      const id = nodes.length;
      nodes.push({
        parent: last,
        bound: entry.bound,
        level,
        file: range?.file ?? -1,
        start: range?.offset ?? 0,
        count: range?.count ?? 0,
        children: [],
      });
      if (level === coarsest) roots.push(id);
      else nodes[last].children.push(id);
      last = id;
    }
    for (const child of entry.children) {
      const below = emit(child, finest - 1, last);
      if (finest <= coarsest) {
        for (const id of below) nodes[last].children.push(id);
      } else {
        for (const id of below) roots.push(id);
      }
    }
    return roots;
  };
  const roots = emit(root, lodLevels - 1, -1);
  return packLodTree(nodes, roots, {
    bounds: root.bound,
    urls: files.map((file) => file.url),
    counts: Float64Array.from(files, (file) => file.count),
  });
}
