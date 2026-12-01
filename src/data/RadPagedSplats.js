import { IndexedSplats } from "./IndexedSplats.js";
import { RAD_PAGE_SIZE, RAD_POOL_PAGE_COUNT } from "./defines.js";
import { lowerBoundRadIndex, readRadIndex } from "./radIndices.js";
function sortIndexBytes(indices) {
  return indices ? indices.values.byteLength + indices.snapshot.size : 0;
}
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
  /** Copies data and zeros SH above numSh; callers retain the packed buffers. */
  writePage(slot, fileStart, data, numSh) {
    if (!Number.isInteger(slot) || slot < 0 || slot >= this.pageCount)
      throw new Error("Invalid RAD page slot");
    this.writeRecords(
      slot * RAD_PAGE_SIZE,
      fileStart,
      data,
      RAD_PAGE_SIZE,
      numSh,
    );
  }
  releasePage(slot) {
    this.releaseChunk(slot * RAD_PAGE_SIZE);
    this.selectedPages[slot] = 0;
    if (this.finalSelectedPages) this.finalSelectedPages[slot] = 0;
  }
  /** Stage packed textures in a free slot while the original page is displayed. */
  copyPageTextures(source, previous, slot) {
    const start = previous * RAD_PAGE_SIZE;
    const target = slot * RAD_PAGE_SIZE;
    for (const [index, array] of source.sourceArrays.entries()) {
      const stride = array.length / source.maxSplats;
      this.sourceArrays[index].set(
        array.subarray(start * stride, (start + RAD_PAGE_SIZE) * stride),
        target * stride,
      );
      this.sourceTextures[index].addLayerUpdate(slot);
      this.sourceTextures[index].needsUpdate = true;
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
      sortIndices: this.sortCenterOwner.keepSortCenters !== false,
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
    this.indexMode = 3;
    this.resolveView = resolveView;
    this.finalCut = undefined;
  }
  *sortRegions() {
    for (const range of this.storageRanges) yield [range, range.selectedCount];
  }
  getSortIndices(start, count, transfer = false) {
    const { values, snapshot } = this.sortIndices;
    // All updated page views travel in one RPC and transfer their shared buffer once.
    if (transfer && values.byteLength)
      return values.subarray(start, start + count);
    return snapshot.slice(start * 4, (start + count) * 4);
  }
  discardSortIndices() {
    this.sortIndices = undefined;
    if (this.finalCut) this.finalCut.sortIndices = undefined;
  }
  getSourceIndex(index) {
    return readRadIndex(this.sourceIndices, index);
  }
  forEachRaycastRange(query, callback) {
    this.assertLive();
    const lowerBound = (slot) =>
      lowerBoundRadIndex(this.sourceIndices, this.numSplats, slot);
    let rangeStart = -1;
    let rangeEnd = -1;
    for (const { start, count, bounds } of this.storageRanges) {
      query.forEachRange(bounds, count, (base, length) => {
        const first = lowerBound(start + base);
        const last = lowerBound(start + base + length);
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
    const view = this.resolveView ? this.resolveView(index) : this;
    return view?.readSplat(index, includeSh, includeBlind);
  }
  readSplat(index, includeSh, includeBlind) {
    return super.getSplat(index, includeSh, includeBlind);
  }
  getStorageIndex(fileIndex) {
    const slot = super.getStorageIndex(fileIndex);
    if (slot === undefined) return;
    const index = lowerBoundRadIndex(this.sourceIndices, this.numSplats, slot);
    if (index < this.numSplats && this.getSourceIndex(index) === slot)
      return slot;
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
      this.numSplats = cut.count;
      this.prepareIndexWords(
        cut.packedIndices.length,
        Math.ceil(cut.count / RAD_PAGE_SIZE) * RAD_PAGE_SIZE,
      ).set(cut.packedIndices);
      this.setIndexRanges(ranges);
    }
    if (changed || !this.sortIndices) this.sortIndices = cut.sortIndices;
    this.centerOnlyBounds = cut.centerOnlyBoundingBox;
    this.bounds = cut.boundingBox;
    return changed;
  }
  /** Internal commit of worker-prepared data; the caller gives up the arrays. */
  commitSelection(cut) {
    const changed = this.commitCut(cut);
    this.finalCut = cut.final;
    if (this.sortCenterOwner.keepSortCenters === false)
      this.discardSortIndices();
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
      sortIndexBytes(this.sortIndices) +
      sortIndexBytes(this.finalCut?.sortIndices) +
      (this.finalCut?.packedIndices.byteLength ?? 0) +
      (this.finalCut?.centerOnlyBoundingBox.byteLength ?? 0) +
      (this.finalCut?.boundingBox.byteLength ?? 0)
    );
  }
  dispose() {
    super.dispose();
    this.discardSortIndices();
    this.finalCut = undefined;
  }
}
