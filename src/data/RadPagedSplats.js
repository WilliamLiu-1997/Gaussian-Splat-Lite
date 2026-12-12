import { IndexedSplats } from "./IndexedSplats.js";
import { RAD_PAGE_SIZE, RAD_POOL_PAGE_COUNT } from "./defines.js";
import { createSortData, sortDataBytes } from "./sortBlock.js";
import { lowerBound } from "./splatData.js";
/** Eight shared 65,536-record RAD slots, one page per texture array layer. */
export class RadPagedSplats extends IndexedSplats {
  constructor({ numSh, indexedSh = false, deferAllocation = false }) {
    super({
      capacity: RAD_POOL_PAGE_COUNT * RAD_PAGE_SIZE,
      layerSize: RAD_PAGE_SIZE,
      numSh,
      indexedSh,
      blockBits: 0,
      packedOpacityGroups: true,
      deferAllocation,
    });
    this.fadeProgress = 1;
    this.fadeKinds = 0;
    this.pageCount = RAD_POOL_PAGE_COUNT;
    this.selectedPages = new Uint32Array(this.pageCount);
  }
  /** A page spans one layer of each packed texture, including smaller SH labels. */
  pageTextureRange(slot, first = 0) {
    let remaining = this.uploadQueue.remainingBytes;
    let end = first;
    while (end < this.packed.textures.length) {
      const texture = this.packed.textures[end];
      if (!texture.layerUpdates.has(slot)) {
        remaining -= texture.image.data.byteLength / this.pageCount;
        if (remaining < 0) break;
      }
      end++;
    }
    return { first, end, complete: end === this.packed.textures.length };
  }

  writePage(slot, fileStart, data, range) {
    if (!Number.isInteger(slot)) throw new Error("Invalid RAD page slot");
    this.writeRecords(
      slot * RAD_PAGE_SIZE,
      fileStart,
      data,
      RAD_PAGE_SIZE,
      range,
    );
  }
  releasePage(slot) {
    this.releaseChunk(slot * RAD_PAGE_SIZE);
    this.selectedPages[slot] = 0;
    if (this.finalSelectedPages) this.finalSelectedPages[slot] = 0;
  }
  /** Stage packed textures in a free slot while the original page is displayed. */
  copyPageTextures(source, previous, slot, { first, end }) {
    const start = previous * RAD_PAGE_SIZE;
    const target = slot * RAD_PAGE_SIZE;
    for (let index = first; index < end; index++) {
      const array = source.packed.arrays[index];
      const stride = array.length / source.maxSplats;
      this.packed.arrays[index].set(
        array.subarray(start * stride, (start + RAD_PAGE_SIZE) * stride),
        target * stride,
      );
      this.packed.textures[index].addLayerUpdate(slot);
      this.packed.textures[index].needsUpdate = true;
    }
    this.uploadQueue?.add(this);
  }
  /** Transfer bounds and file-index maps when the new slot is published. */
  movePageIndex(source, previous, slot) {
    const start = previous * RAD_PAGE_SIZE;
    const target = slot * RAD_PAGE_SIZE;
    const chunk = source.chunks.get(start);
    source.releaseChunk(start);
    this.chunks.set(target, { ...chunk, start: target });
  }
  /** Remove the displayed cut when its scheduler becomes hidden. */
  clearSelection() {
    this.assertLive();
    this.selectedPages.fill(0);
    this.finalSelectedPages = undefined;
    this.fadeKinds = 0;
    this.fadeProgress = 1;
    this.opacities.setGroupOpacity(2, 1);
    this.opacities.setGroupOpacity(3, 1);
  }
  /** Never transfer live texture storage to the preparation worker. */
  snapshotSelection(ranges) {
    this.assertLive();
    return {
      pageCount: this.pageCount,
      opacityBlocks: this.opacities.copyBlocks(),
      ranges,
    };
  }
  /** Internal commit of worker-prepared data; views commit each input's cut. */
  commitSelection(prepared) {
    this.selectedPages = prepared.selectedPages;
    this.finalSelectedPages = prepared.finalSelectedPages;
    this.fadeKinds = prepared.fadeKinds;
    this.fadeProgress = this.fadeKinds ? 0 : 1;
    this.opacities.setGroupOpacity(2, this.fadeKinds ? 0 : 1);
    this.opacities.setGroupOpacity(3, 1);
    this.opacities.commitBlocks(prepared.opacityBlocks, prepared.dirtyLayers);
  }
  /** A normal streaming fade changes only two group coefficients. */
  setFadeProgress(progress) {
    this.assertLive();
    if (progress === this.fadeProgress) return false;
    this.fadeProgress = progress;
    if (!this.fadeKinds) return false;
    const fadeIn = this.opacities.setGroupOpacity(2, progress);
    const fadeOut = this.opacities.setGroupOpacity(3, 1 - progress);
    return (
      (!!(this.fadeKinds & 1) && fadeIn) || (!!(this.fadeKinds & 2) && fadeOut)
    );
  }
  isPageSelected(slot) {
    return this.selectedPages[slot] > 0;
  }
  /** Complete opacity changes; views remove outgoing records themselves. */
  finishFade() {
    const changed = this.setFadeProgress(1);
    if (this.finalSelectedPages) this.selectedPages = this.finalSelectedPages;
    this.finalSelectedPages = undefined;
    this.fadeKinds = 0;
    return changed;
  }
  getByteLength() {
    return (
      super.getByteLength() +
      (this.finalSelectedPages?.byteLength ?? 0) +
      this.selectedPages.byteLength
    );
  }
  dispose() {
    super.dispose();
    this.selectedPages = new Uint32Array(0);
    this.finalSelectedPages = undefined;
  }
}
/**
 * One input's selected records across the shared page pool. Cuts list records
 * in ascending storage order, so picking needs no pool-sized reverse map.
 */
export class RadPageView extends IndexedSplats {
  constructor(storage, palette, resolveView) {
    super({ storage, palette });
    this.resolveView = resolveView;
    this.finalCut = undefined;
  }
  *sortRegions() {
    for (const range of this.storageRanges) yield [range, range.selectedCount];
  }
  rebuildSortIndices() {
    return this.sourceIndices.slice(0, this.numSplats);
  }
  forEachRaycastRange(query, callback) {
    this.assertLive();
    const indices = this.sourceIndices.subarray(0, this.numSplats);
    let rangeStart = -1;
    let rangeEnd = -1;
    for (const { start, count, bounds } of this.storageRanges) {
      query.forEachRange(bounds, count, (base, length) => {
        const first = lowerBound(indices, start + base);
        const last = lowerBound(indices, start + base + length);
        if (first === last) return;
        if (first !== rangeEnd) {
          if (rangeStart >= 0) callback(rangeStart, rangeEnd - rangeStart);
          rangeStart = first;
        }
        rangeEnd = last;
      });
    }
    if (rangeStart >= 0) callback(rangeStart, rangeEnd - rangeStart);
  }
  /** A retained hit is read from the view that holds its page now. */
  getSplat(index, includeSh, includeBlind) {
    const view = this.resolveView(index);
    return view?.readSplat(index, includeSh, includeBlind);
  }
  readSplat(index, includeSh, includeBlind) {
    return super.getSplat(index, includeSh, includeBlind);
  }
  getStorageIndex(fileIndex) {
    const slot = super.getStorageIndex(fileIndex);
    if (slot === undefined) return;
    const indices = this.sourceIndices.subarray(0, this.numSplats);
    if (indices[lowerBound(indices, slot)] === slot) return slot;
  }
  /** Keep record indices and bounds on the same cut. */
  commitCut(cut) {
    this.assertLive();
    const ranges = [];
    for (const [slot, selectedCount] of cut.pages) {
      const start = slot * RAD_PAGE_SIZE;
      const chunk = this.chunks.get(start);
      // Reuse the view's range while its selected records and storage slot match.
      const previous =
        !(cut.changedPages & (1 << slot)) &&
        this.storageRanges.find(
          (range) =>
            range.start === start &&
            range.sortBlock === chunk.sortBlock &&
            range.selectedCount === selectedCount,
        );
      ranges.push(previous || { ...chunk, selectedCount });
    }
    const changed =
      ranges.length !== this.storageRanges.length ||
      ranges.some((range, i) => range !== this.storageRanges[i]);
    if (changed) {
      // Bound index capacity by the pages currently charged to this input.
      this.numSplats = cut.indices.length;
      this.prepareIndexWords(
        cut.indices.length,
        Math.ceil(cut.indices.length / RAD_PAGE_SIZE) * RAD_PAGE_SIZE,
      ).set(cut.indices);
      this.setIndexRanges(ranges);
    }
    // The sort worker takes the cut's selected storage indices.
    if (this.sortCenterOwner.keepSortCenters === false)
      this.sortIndices = undefined;
    else if (changed || !this.sortIndices)
      this.sortIndices = createSortData(cut.indices);
    this.centerOnlyBounds = cut.centerOnlyBoundingBox;
    this.bounds = cut.boundingBox;
    return changed;
  }
  /** Internal commit of worker-prepared data; the caller gives up the arrays. */
  commitSelection(cut) {
    const changed = this.commitCut(cut);
    this.finalCut = cut.final;
    return changed;
  }
  /** The worker already removed outgoing records from the final cut. */
  finishFade() {
    const cut = this.finalCut;
    this.finalCut = undefined;
    if (!cut) return false;
    this.commitCut(cut);
    return true;
  }
  getByteLength() {
    return (
      super.getByteLength() +
      sortDataBytes(this.sortIndices) +
      (this.finalCut?.indices.byteLength ?? 0) +
      (this.finalCut?.centerOnlyBoundingBox.byteLength ?? 0) +
      (this.finalCut?.boundingBox.byteLength ?? 0)
    );
  }
  dispose() {
    super.dispose();
    this.sortIndices = undefined;
    this.finalCut = undefined;
  }
}
