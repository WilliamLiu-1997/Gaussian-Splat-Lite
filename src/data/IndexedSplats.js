import * as THREE from "three";
import { SplatOpacityTable } from "./SplatOpacityTable.js";
import { Splats } from "./Splats.js";
import {
  getBlindLayerUpdates,
  getBlindTextureLayout,
  getBlindUploadBytes,
} from "./blindData.js";
import { decodeBlindFields, getBlindLayoutKey } from "./blindFields.js";
import { SPLAT_TEX_WIDTH } from "./defines.js";
import {
  createSortData,
  sortDataBytes,
  unpackSortCenters,
} from "./sortBlock.js";
import { decodeShRgbToArray } from "./splatCodec.js";
import {
  SH_ARRAY_COUNTS,
  SH_KEYS,
  checkForEachSplatArgs,
  createSplatTextureArrays,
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
function makeTexture(
  data,
  width,
  height,
  depth,
  format = THREE.RGBAIntegerFormat,
) {
  const texture = new THREE.DataArrayTexture(data, width, height, depth);
  texture.format = format;
  texture.type = THREE.UnsignedIntType;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  return texture;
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
      this.sourceArrays = storage.sourceArrays;
      this.sourceCenters = storage.sourceCenters;
      this.sourceTextures = storage.sourceTextures;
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
    this.sourceArrays = [];
    this.sourceTextures = [];
    if (!deferAllocation)
      for (const array of createSplatTextureArrays(capacity, numSh, indexedSh))
        this.allocateTexture(array);
    // Streamed regions must match the batch's Blind layout.
    this.blindFieldGroups = blindFields;
    if (blindFields.length) {
      const layout = getBlindTextureLayout(
        capacity,
        blindFields.length,
        layerSize,
      );
      const packed = new Uint32Array(layout.maxSplats);
      this.splatExtra.blind = blindFields.map((fields, index) => ({
        fields,
        data: packed.subarray(index * capacity, (index + 1) * capacity),
      }));
      this.blindTexture = makeTexture(
        packed,
        layout.width,
        layout.height,
        layout.depth,
        THREE.RedIntegerFormat,
      );
    }
    this.blindLayout = getBlindLayoutKey(this.splatExtra.blind);
  }
  /** Create one packed texture from its array, which may come from a worker. */
  allocateTexture(array) {
    const texture = makeTexture(
      array,
      SPLAT_TEX_WIDTH,
      this.layerSize / SPLAT_TEX_WIDTH,
      this.maxSplats / this.layerSize,
      this.indexedSh && this.sourceArrays.length === 2
        ? THREE.RedIntegerFormat
        : THREE.RGBAIntegerFormat,
    );
    this.sourceArrays.push(array);
    this.sourceTextures.push(texture);
    if (this.sourceArrays.length === 1)
      this.sourceCenters = new Float32Array(
        array.buffer,
        array.byteOffset,
        array.length,
      );
    return texture;
  }
  assertLive() {
    if (this.disposed) throw new Error("Streaming Splat source is disposed");
  }
  initialize(options = {}) {
    // Splats calls initialize once during super(); fixed storage is installed next.
    if (this.sourceArrays !== undefined)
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
    const arrays = [
      ...data.splatArrays,
      ...(this.indexedSh
        ? [data.extra.shLabels]
        : SH_KEYS.slice(0, SH_ARRAY_COUNTS[this.numSh]).map(
            (key) => data.extra[key],
          )),
    ];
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

    const firstLayer = Math.floor(start / this.layerSize);
    const lastLayer = Math.ceil((start + allocation) / this.layerSize);
    const end = textures?.end ?? this.sourceArrays.length;
    for (let index = textures?.first ?? 0; index < end; index++) {
      const target = this.sourceArrays[index];
      const source = arrays[index];
      const stride = target.length / this.maxSplats;
      if (count) target.set(source.subarray(0, count * stride), start * stride);
      target.fill(0, (start + count) * stride, (start + allocation) * stride);
      for (let layer = firstLayer; layer < lastLayer; layer++)
        this.sourceTextures[index].addLayerUpdate(layer);
      this.sourceTextures[index].needsUpdate = true;
    }
    this.uploadQueue?.add(this);
    // Publish the page's bounds and index maps only with its last texture.
    if (end < this.sourceArrays.length) return;

    this.releaseChunk(start);
    // Packed data remains caller-owned, as do its spatial bounds.
    const bounds = data.spatialBounds.slice();
    const { storageOrder, inputToStorage } = data;
    const sortBlock = createSortData(
      data.sortCenters,
      this.sortCenterOwner.keepSortCenters,
    );
    this.chunks.set(start, {
      start,
      fileStart,
      count,
      sortBlock,
      bounds,
      storageOrder,
      inputToStorage,
    });
    const blindTexture = this.blindTexture;
    this.splatExtra.blind?.forEach((group, index) => {
      group.data.set(data.extra.blind[index].data.subarray(0, count), start);
      group.data.fill(0, start + count, start + allocation);
    });
    if (blindTexture) {
      const { width, height } = blindTexture.image;
      for (const layer of getBlindLayerUpdates(
        this.maxSplats,
        this.splatExtra.blind.length,
        start,
        allocation,
        width * height,
      ))
        blindTexture.addLayerUpdate(layer);
      blindTexture.needsUpdate = true;
    }
    this.needsUpdate = true;
  }
  /** Remaining dirty layers; successful uploads clear them in the renderer. */
  get pendingUploadBytes() {
    let bytes = 0;
    for (const texture of [...this.sourceTextures, this.blindTexture])
      if (texture)
        bytes +=
          (texture.layerUpdates.size * texture.image.data.byteLength) /
          texture.image.depth;
    return bytes;
  }
  /** Additional upload bytes for layers in [firstLayer, lastLayer). */
  getUploadBytes(firstLayer, lastLayer) {
    let bytes = 0;
    for (const texture of this.sourceTextures)
      for (let layer = firstLayer; layer < lastLayer; layer++)
        if (!texture.layerUpdates.has(layer))
          bytes += texture.image.data.byteLength / texture.image.depth;
    return (
      bytes +
      getBlindUploadBytes(
        this.maxSplats,
        this.blindFieldGroups.length,
        this.layerSize,
        firstLayer,
        lastLayer,
        this.blindTexture?.layerUpdates,
      )
    );
  }
  /** Allocate empty pool textures and upload written layers before drawing. */
  uploadPending(renderer) {
    for (const texture of [...this.sourceTextures, this.blindTexture]) {
      if (texture && (!texture.source.dataReady || texture.layerUpdates.size)) {
        renderer.initTexture(texture);
        texture.source.dataReady = true;
      }
    }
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
    if (!this.storage) {
      for (const array of this.sourceArrays) bytes += array.byteLength;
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
        sortBlock,
      } of this.chunks.values())
        bytes +=
          bounds.byteLength +
          storageOrder.byteLength +
          inputToStorage.byteLength +
          sortDataBytes(sortBlock);
    }
    return bytes;
  }
  get sortCenterOwner() {
    return this.storage?.sortCenterOwner ?? this.uploadQueue ?? this;
  }
  discardSortCenters() {
    for (const chunk of this.chunks.values()) chunk.sortBlock.data = undefined;
  }
  rebuildSortCenters({ start, count }) {
    return unpackSortCenters(this.sourceArrays, start, count);
  }
  releaseChunk(start) {
    this.chunks.delete(start);
  }
  copySplatRecords(firstTarget, secondTarget, sourceStart, count) {
    this.assertLive();
    this.ensureIndices();
    for (let index = 0; index < count; index++) {
      const source = this.getSourceIndex(sourceStart + index) * 4;
      for (let word = 0; word < 4; word++) {
        firstTarget[index * 4 + word] = this.sourceArrays[0][source + word];
        secondTarget[index * 4 + word] = this.sourceArrays[1][source + word];
      }
    }
  }
  getSplat(index, includeSh = true, includeBlind = true) {
    const source = this.getStorageIndex(index);
    if (source === undefined) return;
    const splat = decodeSplat(this.sourceArrays, source);
    if (includeBlind)
      splat.blind = decodeBlindFields(this.splatExtra.blind, source);
    if (includeSh) {
      const rgb = [0, 0, 0];
      splat.sh = Array.from(
        { length: this.numSh * (this.numSh + 2) },
        (_, coefficient) => {
          const word = this.palette
            ? this.palette.word(this.sourceArrays[2][source], coefficient)
            : this.sourceArrays[2 + (coefficient >> 2)][
                source * 4 + (coefficient & 3)
              ];
          decodeShRgbToArray(word, rgb);
          return new THREE.Color(rgb[0], rgb[1], rgb[2]);
        },
      );
    }

    return splat;
  }
  forEachCenter(callback) {
    this.assertLive();
    this.ensureIndices();
    const centers = this.sourceCenters;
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
      this.sourceCenters,
      this.sourceArrays,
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
    const arrays = this.sourceArrays.map(gather);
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
    uniforms.sourceSplats.value = this.sourceTextures[0];
    uniforms.sourceSplats2.value = this.sourceTextures[1];
    uniforms.shBlock0Texture.value =
      this.sourceTextures[2] ?? Splats.emptyTexture;
    uniforms.shBlock1Texture.value =
      this.sourceTextures[3] ?? Splats.emptyTexture;
    uniforms.shBlock2Texture.value =
      this.sourceTextures[4] ?? Splats.emptyTexture;
    uniforms.shBlock3Texture.value =
      this.sourceTextures[5] ?? Splats.emptyTexture;
    uniforms.shBlock4Texture.value =
      this.sourceTextures[6] ?? Splats.emptyTexture;
    uniforms.shBlock5Texture.value =
      this.sourceTextures[7] ?? Splats.emptyTexture;
    uniforms.shPaletteStride.value = 0;
    this.palette?.bind(uniforms, this.sourceTextures[2]);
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
      for (const texture of this.sourceTextures) disposeDataTexture(texture);
      this.opacities.dispose();
      this.chunks.clear();
    }
    this.uploadQueue = undefined;
    this.sourceArrays = [];
    this.sourceTextures = [];
    this.sourceCenters = new Float32Array(0);
    this.sourceIndices = new Uint32Array(0);
    this.indexTexture = Splats.emptyTexture;
    this.setIndexRanges([]);
    this.disposed = true;
  }
}
