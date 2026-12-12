import { IndexedSplats } from "./IndexedSplats.js";
import { getBlindUploadBytes } from "./blindData.js";
import { SPLAT_TEX_HEIGHT, SPLAT_TEX_WIDTH } from "./defines.js";
import {
  readRegionIndex,
  regionIndexWordCount,
  writeRegionIndices,
} from "./regionIndices.js";
import {
  getSplatTextureBytes,
  resetSplatBounds,
  unionSplatBounds,
} from "./splatData.js";
import { getTextureSize } from "./textureLayout.js";
// Small allocation blocks avoid a separate 2048-Splat texture row per region.
const BLOCK_BITS = 6;
const BLOCK_SIZE = 1 << BLOCK_BITS;
export function sogBatchAllocationSize(count) {
  return Math.ceil(count / BLOCK_SIZE) * BLOCK_SIZE;
}
export function sogBatchTextureLayout(count) {
  // Grow the layer dimensions instead of splitting a chunk into more Meshes.
  // Keep the same backing-array alignment as Splats to avoid a second copy.
  const aligned = getTextureSize(count).maxSplats;
  const layerSize = Math.min(
    SPLAT_TEX_WIDTH * SPLAT_TEX_HEIGHT,
    Math.max(SPLAT_TEX_WIDTH, 2 ** Math.ceil(Math.log2(aligned / 256))),
  );
  return {
    capacity: Math.ceil(aligned / layerSize) * layerSize,
    layerSize,
  };
}

/** Charge only new dirty layers, including the first write before allocation. */
export function regionUploadBytes(
  source,
  capacity,
  start,
  count,
  numSh,
  extra,
) {
  const layout = source?.packed ?? sogBatchTextureLayout(capacity);
  const { layerSize } = layout;
  const first = Math.floor(start / layerSize);
  const end = Math.ceil((start + sogBatchAllocationSize(count)) / layerSize);
  if (source) return layout.getUploadBytes(first, end);
  return (
    getSplatTextureBytes((end - first) * layerSize, numSh, !!extra.shDegree) +
    getBlindUploadBytes(
      layout.capacity,
      extra.blind?.length ?? 0,
      layerSize,
      first,
      end,
    )
  );
}

/** Independently visible regions in fixed source slots. */
export class SogRegionSplats extends IndexedSplats {
  constructor({ capacity, numSh, palette, blindFields, extra, sceneExtra }) {
    super({
      ...sogBatchTextureLayout(capacity),
      numSh,
      blockBits: BLOCK_BITS,
      indexedSh: !!palette,
      palette,
      blindFields,
    });
    this.splatExtra.extra = extra;
    this.splatExtra.sceneExtra = sceneExtra;
    this.activeRanges = new Map();
    this.indicesDirty = false;
    this.boundsDirty = true;
    this.regionBounds = new Map();
  }
  write(start, fileStart, data) {
    this.writeRecords(
      start,
      fileStart,
      data,
      sogBatchAllocationSize(data.numSplats),
    );
    this.regionBounds.set(start, {
      centers: data.centerOnlyBoundingBox.slice(),
      full: data.boundingBox.slice(),
    });
  }
  setOpacity(start, count, opacity) {
    this.assertLive();
    // The scheduler supplies block-aligned slots and clamped fade values.
    const previous = this.opacities.getOpacity(start);
    if (!this.opacities.setOpacity(start, count, opacity)) return;
    const visible = Math.fround(opacity) > 0;
    const visibilityChanged = previous > 0 !== visible;
    if (visibilityChanged) {
      if (visible) this.activeRanges.set(start, count);
      else this.activeRanges.delete(start);
      this.numSplats += visible ? count : -count;
      this.setIndexRanges([]);
      this.indicesDirty = true;
      this.boundsDirty = true;
    }
    return { visibilityChanged };
  }
  /** The batch hides the region before releasing its slot. */
  release(start) {
    this.assertLive();
    this.regionBounds.delete(start);
    this.releaseChunk(start);
  }
  getBoundingBox(centersOnly = true, target = undefined) {
    this.assertLive();
    if (this.boundsDirty) {
      resetSplatBounds(this.centerOnlyBounds);
      resetSplatBounds(this.bounds);
      for (const start of this.activeRanges.keys()) {
        const bounds = this.regionBounds.get(start);
        unionSplatBounds(this.centerOnlyBounds, bounds.centers);
        unionSplatBounds(this.bounds, bounds.full);
      }
      this.boundsDirty = false;
    }
    return super.getBoundingBox(centersOnly, target);
  }
  getByteLength() {
    return super.getByteLength() + this.regionBounds.size * 48;
  }
  /** Visit immutable region records in the same draw order as ensureIndices(). */
  *sortRegions() {
    for (const [start, count] of this.activeRanges)
      yield [this.chunks.get(start), count];
  }
  forEachRaycastRange(query, callback) {
    this.assertLive();
    this.ensureIndices();
    // Each active region occupies one consecutive visible-index range.
    let visibleStart = 0;
    for (const [start, count] of this.activeRanges) {
      const { bounds } = this.chunks.get(start);
      query.forEachRange(bounds, count, (base, length) => {
        callback(visibleStart + base, length);
      });
      visibleStart += count;
    }
  }
  ensureIndices() {
    if (!this.indicesDirty) return;
    const count = this.numSplats;
    this.setIndexRanges(
      Array.from(this.activeRanges.keys(), (start) =>
        this.chunks.get(start),
      ).sort((a, b) => a.start - b.start),
    );

    const words = regionIndexWordCount(this.activeRanges, count);
    const compact = words < count;
    this.indexMode = compact ? 2 : 1;
    const indices = this.prepareIndexWords(Math.min(words, count));
    writeRegionIndices(indices, this.activeRanges, count, compact);
    this.indicesDirty = false;
  }
  getSourceIndex(index) {
    return this.indexMode === 2
      ? readRegionIndex(this.sourceIndices, index)
      : this.sourceIndices[index];
  }
  dispose() {
    super.dispose();
    this.activeRanges.clear();
    this.regionBounds.clear();
    this.indicesDirty = false;
  }
}
