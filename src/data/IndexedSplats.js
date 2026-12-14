import { Color } from "three";
import { decodeBlindFields, getBlindLayoutKey } from "./blindFields.js";
import { IndexedTextures, makeTexture } from "./IndexedTextures.js";
import { readRegionIndex } from "./regionIndices.js";
import { SplatOpacityTable } from "./SplatOpacityTable.js";
import { Splats } from "./Splats.js";
import { decodeShRgbToArray } from "./splatCodec.js";
import {
  SH_ARRAY_COUNTS,
  SH_KEYS,
  checkForEachSplatArgs,
  getSplatTextureCount,
} from "./splatData.js";
import { disposeDataTexture, getTextureSize } from "./textureLayout.js";
import { createSplatReader, createSplatSample, decodeSplat } from "./unpack.js";

function findRange(ranges, key, index) {
  let lo = 0;
  let hi = ranges.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    const range = ranges[mid];
    if (index < range[key]) hi = mid;
    else if (index >= range[key] + range.count) lo = mid + 1;
    else return range;
  }
}

/** Fixed packed storage with file-indexed reads over the current selection.
 * Fades affect display only: records returned to picking retain their source opacity. */
export class IndexedSplats extends Splats {
  constructor({
    capacity,
    layerSize,
    numSh,
    blockBits,
    packedOpacityGroups = false,
    storage,
    deferAllocation = false,
    indexedSh = false,
    palette,
    blindFields = [],
  }) {
    // RAD and SOG supply aligned power-of-two layers.
    if (capacity > 0x1_0000_0000)
      throw new Error("Indexed Splat capacity exceeds 32-bit addressing");
    super();
    this.sourceIndices = new Uint32Array(0);
    this.indexMode = 1;
    this.indexTexture = Splats.emptyTexture;
    this.disposed = false;
    this.fileRanges = [];
    this.storageRanges = [];
    /** Owner's pending-upload queue; written layers wait there for the renderer. */
    this.uploadQueue = undefined;
    // A view draws its own indices from another source's packed records,
    // opacity groups and spatial bounds; that source writes and owns them.
    this.storage = storage;
    this.palette = palette;
    if (storage) {
      this.chunks = storage.chunks;
      this.maxSplats = storage.maxSplats;
      this.layerSize = storage.layerSize;
      this.numSh = storage.numSh;
      this.indexedSh = storage.indexedSh;
      this.blockBits = storage.blockBits;
      this.opacities = storage.opacities;
      this.packed = storage.packed;
      this.needsUpdate = true;
      return;
    }
    this.chunks = new Map();
    this.maxSplats = capacity;
    this.layerSize = layerSize;
    this.numSh = numSh;
    this.indexedSh = indexedSh;
    this.blockBits = blockBits;
    this.opacities = new SplatOpacityTable(
      capacity,
      layerSize,
      blockBits,
      packedOpacityGroups,
    );
    this.packed = new IndexedTextures(
      capacity,
      layerSize,
      numSh,
      indexedSh,
      blindFields,
      deferAllocation,
    );
    this.blindFieldGroups = blindFields;
    if (blindFields.length) {
      this.splatExtra.blind = this.packed.blind;
      this.blindTexture = this.packed.blindTexture;
    }
    this.blindLayout = getBlindLayoutKey(this.splatExtra.blind);
  }
  assertLive() {
    if (this.disposed) throw new Error("Streaming Splat source is disposed");
  }
  initialize(options = {}) {
    // Splats calls initialize once during super(); fixed storage is installed next.
    if (this.disposed !== undefined)
      throw new Error("Streaming sources cannot be reinitialized");
    return super.initialize(options);
  }
  /** Range-based sources can materialize their visible map lazily. */
  ensureIndices() {}
  /** Reserve packed index words and mark the texture for upload. */
  prepareIndexWords(count, maxCapacity = Number.POSITIVE_INFINITY) {
    this.assertLive();
    if (
      count > this.sourceIndices.length ||
      count < this.sourceIndices.length / 4 ||
      this.sourceIndices.length > maxCapacity
    ) {
      const layout = getTextureSize(Math.max(1, Math.ceil(count / 4)), 1);
      const capacity = layout.maxSplats * 4;
      if (capacity !== this.sourceIndices.length) {
        if (this.indexTexture !== Splats.emptyTexture)
          disposeDataTexture(this.indexTexture);
        this.sourceIndices = new Uint32Array(capacity);
        this.indexTexture = makeTexture(
          this.sourceIndices,
          layout.width,
          layout.height,
          layout.depth,
        );
      }
    }
    // A displayed WebGL accumulator or an in-flight read may still use this order.
    if (this.pickReader?.indices === this.sourceIndices) {
      this.sourceIndices = new Uint32Array(this.sourceIndices.length);
      this.indexTexture.image.data = this.sourceIndices;
    }
    this.pickReader = undefined;
    if (this.indexTexture !== Splats.emptyTexture)
      this.indexTexture.needsUpdate = true;
    this.needsUpdate = true;
    return this.sourceIndices;
  }
  /** Copies packed records. Input buffers remain caller-owned for both formats. */
  writeRecords(start, fileStart, data, allocation, textures) {
    this.assertLive();
    const count = data.numSplats;
    if (
      !Number.isSafeInteger(start) ||
      start < 0 ||
      !Number.isSafeInteger(count) ||
      count < 0 ||
      !Number.isSafeInteger(allocation) ||
      allocation < count ||
      start + allocation > this.maxSplats
    )
      throw new Error("Invalid streaming Splat write range");
    if (!!data.extra.shDegree !== this.indexedSh)
      throw new Error("Streaming SH storage representation mismatch");
    if (getBlindLayoutKey(data.extra.blind) !== this.blindLayout)
      throw new Error("Streaming blind field layout mismatch");

    const arrays = [...data.splatArrays];
    if (this.indexedSh) {
      arrays.push(data.extra.shLabels);
    } else {
      for (let i = 0; i < SH_ARRAY_COUNTS[this.numSh]; i++)
        arrays.push(data.extra[SH_KEYS[i]]);
    }

    if (
      arrays.length !== getSplatTextureCount(this.numSh, this.indexedSh) ||
      arrays.some(
        (array, index) =>
          count > 0 &&
          (!(array instanceof Uint32Array) ||
            array.length < count * (this.indexedSh && index === 2 ? 1 : 4)),
      )
    )
      throw new Error("Incomplete packed Splat or SH records");

    const complete = this.packed.write(
      start,
      count,
      allocation,
      arrays,
      textures,
    );
    this.uploadQueue?.add(this);
    // Publish the page's bounds and index maps only with its last texture.
    if (!complete) return;

    this.releaseChunk(start);
    // Packed data remains caller-owned, as do its spatial bounds.
    const bounds = data.spatialBounds.slice();
    const { storageOrder, inputToStorage } = data;
    this.chunks.set(start, {
      start,
      fileStart,
      count,
      bounds,
      storageOrder,
      inputToStorage,
    });
    if (this.blindTexture)
      this.packed.writeBlind(start, count, allocation, data.extra.blind);
    this.needsUpdate = true;
  }
  get pendingUploadBytes() {
    return this.packed.pendingUploadBytes;
  }
  uploadPending(renderer) {
    this.packed.uploadPending(renderer);
  }
  setIndexRanges(ranges) {
    this.storageRanges = ranges;
    this.fileRanges = ranges.slice().sort((a, b) => a.fileStart - b.fileStart);
    this.lastRange = undefined;
  }
  getStorageIndex(fileIndex) {
    if (this.disposed || !Number.isSafeInteger(fileIndex)) return;
    this.ensureIndices();
    const range = findRange(this.fileRanges, "fileStart", fileIndex);
    if (!range) return;
    return range.start + range.inputToStorage[fileIndex - range.fileStart];
  }
  getSourceIndex(index) {
    return this.sourceIndices[index];
  }
  getFileIndex(visibleIndex) {
    return this.getFileIndexFromSlot(this.getSourceIndex(visibleIndex));
  }
  getFileIndexFromSlot(slot) {
    let range = this.lastRange;
    if (!range || slot < range.start || slot >= range.start + range.count)
      this.lastRange = range = findRange(this.storageRanges, "start", slot);
    return range.fileStart + range.storageOrder[slot - range.start];
  }
  getNumSh() {
    return this.numSh;
  }
  /** Estimated GPU storage for packed records, render indices and opacity tables. */
  getTextureByteLength() {
    let bytes = this.sourceIndices.byteLength;
    // A view's records and opacity groups count toward its storage.
    if (!this.storage && !this.disposed) {
      for (const array of this.packed.arrays) bytes += array.byteLength;
      bytes += this.blindTexture?.image.data.byteLength ?? 0;
      bytes += this.opacities.byteLength + (this.palette?.byteLength ?? 0);
    }
    return bytes;
  }
  getByteLength() {
    let bytes =
      this.getTextureByteLength() +
      this.centerOnlyBounds.byteLength +
      this.bounds.byteLength;
    if (!this.storage) {
      for (const {
        bounds,
        storageOrder,
        inputToStorage,
      } of this.chunks.values())
        bytes +=
          bounds.byteLength +
          storageOrder.byteLength +
          inputToStorage.byteLength;
    }
    return bytes;
  }
  releaseChunk(start) {
    const chunk = this.chunks.get(start);
    if (chunk?.retainBlind) {
      chunk.savedBlind = this.splatExtra.blind.map(({ fields, data }) => ({
        fields,
        data: data.slice(start, start + chunk.count),
      }));
    }
    this.chunks.delete(start);
  }
  copySplatRecords(firstTarget, secondTarget, sourceStart, count) {
    this.assertLive();
    this.ensureIndices();
    for (let index = 0; index < count; index++) {
      const source = this.getSourceIndex(sourceStart + index) * 4;
      for (let word = 0; word < 4; word++) {
        firstTarget[index * 4 + word] = this.packed.arrays[0][source + word];
        secondTarget[index * 4 + word] = this.packed.arrays[1][source + word];
      }
    }
  }
  getSplat(index, includeSh = true, includeBlind = true) {
    const source = this.getStorageIndex(index);
    if (source === undefined) return;
    const splat = decodeSplat(this.packed.arrays, source);
    if (includeBlind)
      splat.blind = decodeBlindFields(this.splatExtra.blind, source);
    if (includeSh) {
      const rgb = [0, 0, 0];
      splat.sh = Array.from(
        { length: this.numSh * (this.numSh + 2) },
        (_, coefficient) => {
          const word = this.palette
            ? this.palette.word(this.packed.arrays[2][source], coefficient)
            : this.packed.arrays[2 + (coefficient >> 2)][
                source * 4 + (coefficient & 3)
              ];
          decodeShRgbToArray(word, rgb);
          return new Color(rgb[0], rgb[1], rgb[2]);
        },
      );
    }

    return splat;
  }
  createPickReader() {
    this.ensureIndices();
    if (this.pickReader) return this.pickReader;

    const { indexMode, sourceIndices: indices, storageRanges: ranges } = this;
    const { blind } = this.splatExtra;
    if (blind) for (const range of ranges) range.retainBlind = true;
    this.pickReader = {
      indices,
      read(drawIndex) {
        const slot =
          indexMode === 2
            ? readRegionIndex(indices, drawIndex)
            : indices[drawIndex];
        const range = findRange(ranges, "start", slot);
        const local = slot - range.start;
        return {
          index: range.fileStart + range.storageOrder[local],
          blind: decodeBlindFields(
            range.savedBlind ?? blind,
            range.savedBlind ? local : slot,
          ),
        };
      },
    };
    return this.pickReader;
  }
  forEachCenter(callback) {
    this.assertLive();
    this.ensureIndices();
    const centers = this.packed.centers;
    for (let index = 0; index < this.numSplats; index++) {
      const slot = this.getSourceIndex(index);
      const offset = slot * 4;
      callback(
        this.getFileIndexFromSlot(slot),
        centers[offset],
        centers[offset + 1],
        centers[offset + 2],
      );
    }
  }
  forEachSplat(callback, options = {}) {
    const { step = 1 } = options;
    checkForEachSplatArgs(callback, step);
    this.forEachSplatFrom(callback, createSplatSample(options), step, 0);
  }
  /** Return the offset of the next sample in the following batch. */
  forEachSplatFrom(callback, sample, step, start) {
    this.assertLive();
    if (start >= this.numSplats) return start - this.numSplats;
    this.ensureIndices();
    const read = createSplatReader(
      sample,
      this.packed.centers,
      this.packed.arrays,
    );
    let index = start;
    for (; index < this.numSplats; index += step) {
      const slot = this.getSourceIndex(index);
      callback(read(this.getFileIndexFromSlot(slot), slot));
    }
    return index - this.numSplats;
  }
  takeData() {
    this.assertLive();
    this.ensureIndices();
    const count = this.numSplats;
    const gather = (source) => {
      const stride = source.length / this.maxSplats;
      const target = new Uint32Array(count * stride);
      for (let index = 0; index < count; index++) {
        const offset = this.getSourceIndex(index) * stride;
        for (let word = 0; word < stride; word++)
          target[index * stride + word] = source[offset + word];
      }
      return target;
    };
    const arrays = this.packed.arrays.map(gather);
    const data = {
      numSplats: count,
      splatArrays: [arrays[0], arrays[1]],
      extra: this.indexedSh
        ? {
            shLabels: arrays[2],
            shDegree: this.numSh,
            // Another view or a cached chunk may still bind this palette.
            shPalette: this.palette?.data.slice(),
          }
        : Object.fromEntries(
            arrays.slice(2).map((array, index) => [SH_KEYS[index], array]),
          ),
    };
    data.extra.extra = this.extra;
    if (this.splatExtra.blind?.length)
      data.extra.blind = this.splatExtra.blind.map(({ fields, data }) => ({
        fields,
        data: gather(data),
      }));
    this.dispose();
    return data;
  }
  setTextureUniforms(uniforms) {
    this.assertLive();
    this.ensureIndices();
    uniforms.sourceSplats.value = this.packed.textures[0];
    uniforms.sourceSplats2.value = this.packed.textures[1];
    uniforms.shBlock0Texture.value =
      this.packed.textures[2] ?? Splats.emptyTexture;
    uniforms.shBlock1Texture.value =
      this.packed.textures[3] ?? Splats.emptyTexture;
    uniforms.shBlock2Texture.value =
      this.packed.textures[4] ?? Splats.emptyTexture;
    uniforms.shBlock3Texture.value =
      this.packed.textures[5] ?? Splats.emptyTexture;
    uniforms.shBlock4Texture.value =
      this.packed.textures[6] ?? Splats.emptyTexture;
    uniforms.shBlock5Texture.value =
      this.packed.textures[7] ?? Splats.emptyTexture;
    uniforms.shPaletteStride.value = 0;
    this.palette?.bind(uniforms, this.packed.textures[2]);
    uniforms.sourceLayerBits.value = Math.log2(this.layerSize);
    uniforms.sourceLayerMask.value = this.layerSize - 1;
    uniforms.sourceBlockBits.value = this.blockBits;
    uniforms.sourcePackedGroups.value = this.opacities.packedGroups;
    uniforms.sourceBlocks.value = this.opacities.texture;
    uniforms.sourceOpacities.value = this.opacities.opacityTexture;
    uniforms.sourceIndexMode.value = this.indexMode;
    uniforms.sourceIndices.value = this.indexTexture;
    this.needsUpdate = false;
  }
  dispose() {
    if (this.disposed) return;
    // Views borrow their input's palette; owners release it through Splats.
    if (this.storage) {
      this.palette = undefined;
      this.blindTexture = undefined;
    }
    super.dispose();
    if (this.indexTexture !== Splats.emptyTexture)
      disposeDataTexture(this.indexTexture);
    if (this.storage) {
      // Shared records, opacity groups and bounds stay with the storage.
      this.storage = undefined;
      this.chunks = new Map();
    } else {
      this.uploadQueue?.delete(this);
      this.packed.dispose();
      this.opacities.dispose();
      this.chunks.clear();
    }
    this.uploadQueue = undefined;
    this.packed = undefined;
    this.pickReader = undefined;
    this.sourceIndices = new Uint32Array(0);
    this.indexTexture = Splats.emptyTexture;
    this.setIndexRanges([]);
    this.disposed = true;
  }
}
