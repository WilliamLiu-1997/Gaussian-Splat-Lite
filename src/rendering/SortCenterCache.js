/**
 * Snapshots mesh layouts for one sort worker. Each block's XYZ, and each RAD
 * view's selected indices, is transferred to the first worker that sorts it
 * and returned when that worker stops using it. Any other worker, such as a
 * capture's or a second renderer's, receives copies made in the owning worker;
 * one of them takes over as owner when the first stops using the buffer.
 */
export class SortCenterCache {
  constructor() {
    this.meshes = new Map();
    // Entries whose buffer, or a copy of it, is in the worker.
    this.held = new Map();
    this.worker = undefined;
    this.closing = undefined;
  }
  /** The worker is gone; a buffer only it had is rebuilt when next sorted. */
  dispose() {
    this.meshes.clear();
    for (const entry of this.held.values()) this.drop(entry);
    this.held.clear();
  }
  /** Take every buffer back, then end the worker: before a shrink, or with its renderer. */
  close(worker) {
    this.closing ??= this.send(worker, [], [], new Map())
      .catch(() => {})
      .finally(() => {
        worker.dispose();
        this.closing = undefined;
      });
    return this.closing;
  }
  async upload(mapping, worker) {
    const meshes = new Map();
    const updates = [];
    const needed = new Map();
    const need = (entry, rebuild) => {
      if (!this.held.has(entry.id)) needed.set(entry.id, { entry, rebuild });
      return entry.id;
    };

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
        // A RAD view sorts the records its cut selects from each page.
        const indices = source.sortIndices;
        if (indices)
          update.indices = need(indices, () => source.rebuildSortIndices());
        let start = 0;
        for (const [chunk, visibleCount] of source.sortRegions()) {
          if (start === count) break;
          const length = Math.min(visibleCount, count - start);
          const block = chunk.sortBlock;
          const cached = previous?.ranges.get(block);
          const range = {
            block: need(block, () => source.rebuildSortCenters(chunk)),
            count: length,
          };
          if (chunk !== cached?.chunk || length > cached.count) {
            range.update = true;
            if (indices) {
              range.start = start;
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

    // Wait for a disposing renderer to return its buffers, and borrow those
    // another worker owns. Nothing may yield between the last check here and
    // the claims below, or two caches could claim the same buffer.
    const copies = new Map();
    for (;;) {
      const closing = [];
      for (const { entry } of needed.values())
        if (entry.owner?.closing) closing.push(entry.owner.closing);
      if (closing.length) {
        await Promise.all(closing);
        continue;
      }
      const lenders = new Map();
      for (const [id, { entry }] of needed) {
        const { owner } = entry;
        if (!owner || copies.has(id)) continue;
        if (!lenders.has(owner)) lenders.set(owner, []);
        lenders.get(owner).push(id);
      }
      if (!lenders.size) break;
      // The owning worker makes the copies, off this thread.
      await Promise.all(
        Array.from(lenders, async ([owner, ids]) => {
          const lender = owner.worker;
          try {
            const data = await lender.call("copySortData", ids);
            // A missing copy may already belong to another worker.
            data.forEach((copy, index) => {
              if (copy) copies.set(ids[index], copy);
            });
          } catch (error) {
            if (!lender.disposed) throw error;
          }
        }),
      );
    }
    if (this.closing || worker.disposed) return;

    const uploads = [];
    for (const [id, { entry, rebuild }] of needed) {
      // A copy serves only while another worker still owns the original.
      let data = entry.owner ? copies.get(id) : undefined;
      if (data) {
        entry.borrowers ??= new Set();
        entry.borrowers.add(this);
      } else {
        // Take the original, rebuilding it here only after a worker lost it.
        if (!entry.data?.byteLength) entry.data = rebuild();
        data = entry.data;
        entry.owner = this;
      }
      this.held.set(id, entry);
      uploads.push({ id, data });
    }
    await this.send(worker, updates, uploads, meshes);
  }
  async send(worker, updates, uploads, meshes) {
    this.worker = worker;
    const released = await worker
      .call("setSortCenterState", { meshes: updates, uploads })
      .catch((error) => {
        // Its state is unknown now: a new worker starts from rebuilt buffers.
        worker.dispose(error);
        throw error;
      });
    if (worker.disposed) return;
    for (const { id, data } of released) {
      // A resident region can enter the selection again after its fade.
      this.drop(this.held.get(id), data);
      this.held.delete(id);
    }
    this.meshes = meshes;
  }
  /** The worker no longer has this entry; `data` is the buffer it returned, if any. */
  drop(entry, data) {
    if (entry.owner !== this) {
      entry.borrowers?.delete(this);
      return;
    }
    // A worker holding a copy takes over, so no second buffer idles on this thread.
    const [heir] = entry.borrowers ?? [];
    entry.owner = heir;
    if (heir) entry.borrowers.delete(heir);
    else entry.data = data;
  }
}
