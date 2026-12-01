/** Snapshots mesh layouts and transfers each source block once per sort worker. */
export class SortCenterCache {
  constructor() {
    this.meshes = new Map();
    this.blocks = new Set();
  }
  dispose() {
    this.meshes.clear();
    this.blocks.clear();
  }
  async upload(mapping, worker) {
    const meshes = new Map();
    const updates = [];
    const uploads = new Map();

    for (const {
      node,
      source,
      matrixWorld,
      base,
      count,
      centerVersion,
    } of mapping) {
      if (!source) throw new Error("Splat mapping has no source");
      const previous = this.meshes.get(node);
      const matrix = previous?.matrix.equals(matrixWorld)
        ? previous.matrix
        : matrixWorld.clone();
      const update = { id: node.id, base };
      if (matrix !== previous?.matrix) update.matrix = matrix.elements;
      let ranges = previous?.ranges;
      if (
        previous?.source !== source ||
        previous.centerVersion !== centerVersion ||
        previous.count !== count
      ) {
        ranges = new Map();
        update.ranges = [];
        if (
          !Number.isSafeInteger(count) ||
          count < 0 ||
          count > source.numSplats
        )
          throw new Error("Invalid sort center range");
        let start = 0;
        for (const [chunk, visibleCount] of source.sortRegions()) {
          if (start === count) break;
          const length = Math.min(visibleCount, count - start);
          const block = chunk.sortBlock;
          const cached = previous?.ranges.get(block);
          if (!this.blocks.has(block.id)) uploads.set(block.id, block);

          const range = { block: block.id, count: length };
          if (chunk !== cached?.chunk || length > cached.count) {
            range.update = true;
            if (source.getSortIndices) {
              range.indices = source.getSortIndices(start, length);
              range.pageStart = chunk.start;
            }
            ranges.set(block, { chunk, count: length });
          } else ranges.set(block, cached);
          update.ranges.push(range);
          start += length;
        }
      }
      updates.push(update);
      meshes.set(node, { source, centerVersion, count, ranges, matrix });
    }

    const released = await worker.call("setSortCenterState", {
      meshes: updates,
      blockUploads: Array.from(uploads.values()),
    });
    if (worker.disposed) return;
    for (const id of uploads.keys()) this.blocks.add(id);
    for (const id of released) this.blocks.delete(id);
    this.meshes = meshes;
  }
}
