import * as THREE from "three";
import { loadSplatData } from "../loaders/loadSplatData.js";
import { packBlindData } from "./blindData.js";
import { decodeBlindFields } from "./blindFields.js";
import {
  SPLAT_BLOCKS_DISABLED,
  SPLAT_BOUNDS_BLOCK_SIZE,
  SPLAT_TEX_WIDTH_BITS,
} from "./defines.js";
import { ShPalette } from "./shPalette.js";
import { decodeShRgbToArray } from "./splatCodec.js";
import {
  SH_KEYS,
  getSplatByteLength,
  getSplatShDegree,
  lowerBound,
  resetSplatBounds,
} from "./splatData.js";
import { disposeDataTexture, getTextureSize } from "./textureLayout.js";
import { decodeSplat } from "./unpack.js";
const SH_TEXTURE_KEYS = [...SH_KEYS, "shLabels"];
function packedCenters(words) {
  return new Float32Array(words.buffer, words.byteOffset, words.length);
}
function validateInitializationInputs(options) {
  if ("splatArrays" in options)
    throw new Error(
      "splatArrays initialization is not supported; use url, file, or fileBytes",
    );
  const inputs = [];
  if (options.url !== undefined) inputs.push("url");
  if (options.file !== undefined) inputs.push("file");
  if (options.fileBytes !== undefined) inputs.push("fileBytes");
  if (inputs.length > 1) {
    throw new Error(
      `Splats initialization inputs are mutually exclusive; provide only one of url, file, or fileBytes (received: ${inputs.join(", ")})`,
    );
  }
  return inputs.length > 0;
}
function createDecodedState(data) {
  const [first, second] = data.splatArrays;
  if (first.length !== second.length) {
    throw new Error("splatArrays must have the same length");
  }
  if (first.length % 4 !== 0) {
    throw new Error("splatArrays must contain complete four-word records");
  }
  const inputCapacity = first.length / 4;
  const numSplats = data.numSplats;
  if (
    !Number.isSafeInteger(numSplats) ||
    numSplats < 0 ||
    numSplats > inputCapacity
  ) {
    throw new Error("numSplats must be an integer within splatArrays");
  }
  if (
    data.sortCenters !== undefined &&
    data.sortCenters.length < numSplats * 3
  ) {
    throw new Error("sortCenters is smaller than numSplats");
  }
  if (
    data.storageOrder?.length !== numSplats ||
    data.inputToStorage?.length !== numSplats ||
    (data.fileIndices && data.fileIndices.length !== numSplats)
  )
    throw new Error("Incomplete splat index mapping");
  if (data.centerOnlyBoundingBox?.length !== 6)
    throw new Error("Decoded center bounds must contain six values");
  if (data.boundingBox?.length !== 6)
    throw new Error("Decoded bounds must contain six values");
  if (
    data.spatialBounds?.length !==
    Math.ceil(numSplats / SPLAT_BOUNDS_BLOCK_SIZE) * 6
  )
    throw new Error("Incorrect spatial bounds block length");
  if (
    data.extra.shDegree &&
    (!(data.extra.shLabels instanceof Uint32Array) ||
      data.extra.shLabels.length < numSplats)
  )
    throw new Error("Incomplete shared SH labels");
  for (const { data: array } of data.extra.blind ?? [])
    if (!(array instanceof Uint32Array) || array.length < numSplats)
      throw new Error("Incomplete blind records");
  const maxSplats = getTextureSize(inputCapacity).maxSplats;
  let splatArrays = data.splatArrays;
  if (maxSplats !== inputCapacity) {
    splatArrays = [
      new Uint32Array(maxSplats * 4),
      new Uint32Array(maxSplats * 4),
    ];
    splatArrays[0].set(first);
    splatArrays[1].set(second);
  }
  packBlindData(data.extra.blind, numSplats, maxSplats);
  return { ...data, maxSplats, splatArrays };
}
function createEmptyState() {
  const bounds = new Float32Array(6);
  resetSplatBounds(bounds);
  return {
    maxSplats: 0,
    numSplats: 0,
    splatArrays: [new Uint32Array(0), new Uint32Array(0)],
    spatialBounds: new Float32Array(0),
    centerOnlyBoundingBox: bounds,
    boundingBox: bounds.slice(),
    extra: {},
  };
}
/** An encoded splat source with two 16-byte texture records per splat. */
export class Splats {
  constructor(options = {}) {
    this.maxSplats = 0;
    this.numSplats = 0;
    this.splatArrays = [new Uint32Array(0), new Uint32Array(0)];
    this.splatExtra = {};
    this.isInitialized = false;
    this.needsUpdate = true;
    this.shTextures = {};
    this.blindTexture = undefined;
    this.textures = [Splats.emptyTexture, Splats.emptyTexture];
    this.initialized = Promise.resolve(this);
    this.initialize(options);
  }
  initialize(options = {}) {
    const isAsync = validateInitializationInputs(options);
    return this.startInitialization(
      isAsync ? (signal) => loadSplatData({ ...options, signal }) : undefined,
    );
  }
  startInitialization(load) {
    const state = createEmptyState();
    this.loadController?.abort();
    const controller = load ? new AbortController() : undefined;
    this.loadController = controller;
    this.isInitialized = false;
    this.commitState(state);
    if (controller) {
      // Publish the readiness promise before starting the file load.
      this.initialized = Promise.resolve()
        .then(() => {
          controller.signal.throwIfAborted();
          return load(controller.signal);
        })
        .then((decoded) => {
          if (this.loadController === controller) {
            this.commitState(createDecodedState(decoded));
            this.isInitialized = true;
          }
          return this;
        })
        .finally(() => {
          if (this.loadController === controller)
            this.loadController = undefined;
        });
      // Disposing may cancel a load whose readiness promise was not observed.
      void this.initialized.catch(() => {});
    } else {
      this.isInitialized = true;
      this.initialized = Promise.resolve(this);
    }
    return this.initialized;
  }
  commitState(state) {
    this.disposeTextures();
    this.maxSplats = state.maxSplats;
    this.numSplats = state.numSplats;
    this.splatArrays = state.splatArrays;
    this.sortCenters = state.sortCenters;
    this.fileIndices = state.fileIndices;
    this.storageOrder = state.storageOrder;
    this.inputToStorage = state.inputToStorage;
    this.centerOnlyBounds = state.centerOnlyBoundingBox;
    this.bounds = state.boundingBox;
    this.spatialBounds = state.spatialBounds;
    this.splatExtra = state.extra;
    this.blindFieldGroups = (state.extra.blind ?? []).map(
      ({ fields }) => fields,
    );
    this.palette = state.extra.shPalette
      ? new ShPalette(state.extra.shPalette, state.extra.shDegree)
      : undefined;
    if (this.palette) this.splatExtra.shPalette = undefined;
    this.needsUpdate = true;
  }
  /** @internal Adopt a loader result with precomputed bounds. */
  initializeDecoded(data) {
    const state = createDecodedState(data);
    this.initialize();
    this.commitState(state);
  }
  dispose() {
    this.loadController?.abort();
    this.loadController = undefined;
    this.isInitialized = false;
    this.commitState(createEmptyState());
  }
  disposeTextures() {
    this.palette?.dispose();
    this.palette = undefined;
    this.disposeMainTextures();
    for (const texture of Object.values(this.shTextures)) {
      if (texture) disposeDataTexture(texture);
    }
    this.shTextures = {};
    if (this.blindTexture) disposeDataTexture(this.blindTexture);
    this.blindTexture = undefined;
  }
  getNumSplats() {
    return this.numSplats;
  }
  /** @internal Copy cached local bounds into the target box. */
  getBoundingBox(centersOnly = true, target = new THREE.Box3()) {
    if (!this.isInitialized) throw new Error("Splats is not initialized");
    const bounds = centersOnly ? this.centerOnlyBounds : this.bounds;
    target.min.fromArray(bounds, 0);
    target.max.fromArray(bounds, 3);
    return target;
  }
  getNumSh() {
    return getSplatShDegree(this.splatExtra);
  }
  /** Application-defined JSON from the current SOG file's extras. */
  get extra() {
    return this.splatExtra.extra;
  }
  /** Application-defined JSON from the owning scene's lod-meta.json extras. */
  get sceneExtra() {
    return this.splatExtra.sceneExtra;
  }
  /** SOG v3 field definitions, grouped by their packed texture. */
  get blindFields() {
    return this.blindFieldGroups;
  }
  getBlindTexture() {
    const blind = this.splatExtra.blind;
    if (!this.blindTexture && blind?.length) {
      const { width, height, depth } = getTextureSize(
        this.maxSplats * blind.length,
      );
      const packed = new Uint32Array(blind[0].data.buffer);
      this.blindTexture = newUintArrayTexture(
        packed,
        width,
        height,
        depth,
        THREE.RedIntegerFormat,
      );
    }
    return this.blindTexture;
  }
  /** Estimated GPU storage for this source's cached textures. */
  getTextureByteLength() {
    let bytes = this.blindTexture?.image.data.byteLength ?? 0;
    for (const texture of this.textures) {
      if (texture !== Splats.emptyTexture)
        bytes += texture.image.data.byteLength;
    }
    for (const texture of Object.values(this.shTextures)) {
      if (texture) bytes += texture.image.data.byteLength;
    }
    if (this.shTextures.shLabels) bytes += this.palette?.byteLength ?? 0;
    return bytes;
  }
  /** Current retained bytes for encoded Splat, sort-center, and SH arrays. */
  getByteLength() {
    return (
      (this.palette?.byteLength ?? 0) +
      getSplatByteLength({
        splatArrays: this.splatArrays,
        sortCenters: this.sortCenters,
        storageOrder: this.storageOrder,
        fileIndices: this.fileIndices,
        inputToStorage: this.inputToStorage,
        centerOnlyBoundingBox: this.centerOnlyBounds,
        boundingBox: this.bounds,
        spatialBounds: this.spatialBounds,
        extra: this.splatExtra,
      })
    );
  }
  /** @internal Consume owned arrays for transfer to a streaming worker. */
  takeData() {
    if (!this.isInitialized) throw new Error("Splats is not initialized");
    const data = {
      numSplats: this.numSplats,
      splatArrays: this.splatArrays,
      sortCenters: this.sortCenters,
      storageOrder: this.storageOrder,
      fileIndices: this.fileIndices,
      inputToStorage: this.inputToStorage,
      centerOnlyBoundingBox: this.centerOnlyBounds,
      boundingBox: this.bounds,
      spatialBounds: this.spatialBounds,
      extra: this.splatExtra,
    };
    // This source owns its palette and is disposed below, so hand it over.
    if (this.palette) data.extra.shPalette = this.palette.data;
    this.dispose();
    return data;
  }
  getStorageIndex(fileIndex) {
    // Full-file RAD loads retain only leaves. Their file indices can have gaps.
    const index = this.fileIndices
      ? lowerBound(this.fileIndices, fileIndex)
      : fileIndex;
    if (
      !Number.isSafeInteger(fileIndex) ||
      index < 0 ||
      index >= this.numSplats ||
      (this.fileIndices && this.fileIndices[index] !== fileIndex)
    )
      return;
    return this.inputToStorage[index];
  }
  getSplat(inputIndex, includeSh = true, includeBlind = true) {
    const index = this.getStorageIndex(inputIndex);
    if (index === undefined) return;
    const splat = decodeSplat(this.splatArrays, index);
    if (includeBlind)
      splat.blind = decodeBlindFields(this.splatExtra.blind, index);
    if (includeSh) {
      splat.sh = decodeSplatSh(
        this.splatExtra,
        index,
        this.getNumSh(),
        this.splatExtra.shLabels?.[index],
        this.palette,
      );
    }

    return splat;
  }
  /** @internal Consecutive visible records surviving spatial block picking. */
  forEachRaycastRange(query, callback) {
    query.forEachRange(this.spatialBounds, this.numSplats, callback);
  }
  copySplatRecords(firstTarget, secondTarget, sourceStart, count) {
    const wordStart = sourceStart * 4;
    const wordEnd = wordStart + count * 4;
    firstTarget.set(this.splatArrays[0].subarray(wordStart, wordEnd));
    secondTarget.set(this.splatArrays[1].subarray(wordStart, wordEnd));
  }
  copySortCenters(target, targetStart, count) {
    if (count > this.numSplats || targetStart + count * 3 > target.length) {
      throw new Error("Invalid sort center copy range");
    }
    target.set(this.getSortCenters().subarray(0, count * 3), targetStart);
  }
  getSortCenters() {
    if (this.sortCenters) return this.sortCenters;
    const centers = new Float32Array(this.numSplats * 3);
    const [splatA, splatB] = this.splatArrays;
    const centerView = packedCenters(splatA);
    for (let index = 0; index < this.numSplats; index += 1) {
      const i3 = index * 3;
      const i4 = index * 4;
      const disabled =
        splatB[i4 + 1] >>> 16 === 0xfc00 && splatB[i4 + 2] === 0xfc00fc00;
      centers[i3] = disabled ? Number.NaN : centerView[i4];
      centers[i3 + 1] = disabled ? Number.NaN : centerView[i4 + 1];
      centers[i3 + 2] = disabled ? Number.NaN : centerView[i4 + 2];
    }
    this.sortCenters = centers;
    return centers;
  }
  getFileIndex(storageIndex) {
    const index = this.storageOrder[storageIndex];
    return this.fileIndices ? this.fileIndices[index] : index;
  }
  forEachCenter(callback) {
    const centers = packedCenters(this.splatArrays[0]);
    for (let index = 0; index < this.numSplats; index += 1) {
      const offset = index * 4;
      callback(
        this.getFileIndex(index),
        centers[offset],
        centers[offset + 1],
        centers[offset + 2],
      );
    }
  }
  forEachSplat(callback, step = 1) {
    if (!Number.isSafeInteger(step) || step < 1)
      throw new RangeError("Expected a positive integer step");
    let splat;
    for (let index = 0; index < this.numSplats; index += step) {
      splat = decodeSplat(this.splatArrays, index, splat);
      callback(
        this.getFileIndex(index),
        splat.center,
        splat.scales,
        splat.quaternion,
        splat.opacity,
        splat.color,
      );
    }
  }
  setTextureUniforms(uniforms) {
    const [splats, splats2] = this.getSplatTextures();
    const sh = this.getShTextures();
    const height = splats.image.height;
    const layerBits = SPLAT_TEX_WIDTH_BITS + Math.ceil(Math.log2(height));
    uniforms.sourceLayerBits.value = layerBits;
    uniforms.sourceLayerMask.value = 2 ** layerBits - 1;
    uniforms.sourceBlockBits.value = SPLAT_BLOCKS_DISABLED;
    uniforms.sourcePackedGroups.value = false;
    uniforms.sourceBlocks.value = Splats.emptyTexture;
    uniforms.sourceOpacities.value = Splats.emptyTexture;
    uniforms.sourceIndexed.value = false;
    uniforms.sourceIndices.value = Splats.emptyTexture;
    uniforms.sourceSplats.value = splats;
    uniforms.sourceSplats2.value = splats2;
    uniforms.shBlock0Texture.value = sh.shBlock0 ?? Splats.emptyTexture;
    uniforms.shBlock1Texture.value = sh.shBlock1 ?? Splats.emptyTexture;
    uniforms.shBlock2Texture.value = sh.shBlock2 ?? Splats.emptyTexture;
    uniforms.shBlock3Texture.value = sh.shBlock3 ?? Splats.emptyTexture;
    uniforms.shBlock4Texture.value = sh.shBlock4 ?? Splats.emptyTexture;
    uniforms.shBlock5Texture.value = sh.shBlock5 ?? Splats.emptyTexture;
    uniforms.shLabelsTexture.value = sh.shLabels ?? Splats.emptyTexture;
    uniforms.shPaletteStride.value = 0;
    this.palette?.bind(uniforms);
    this.needsUpdate = false;
  }
  getSplatTextures() {
    if (this.maxSplats === 0 || this.splatArrays[0].length === 0) {
      return [Splats.emptyTexture, Splats.emptyTexture];
    }
    if (this.textures[0] === Splats.emptyTexture) {
      const { width, height, depth } = getTextureSize(this.maxSplats);
      this.textures = [
        newUintArrayTexture(this.splatArrays[0], width, height, depth),
        newUintArrayTexture(this.splatArrays[1], width, height, depth),
      ];
    } else if (this.needsUpdate) {
      this.textures[0].needsUpdate = true;
      this.textures[1].needsUpdate = true;
    }
    return this.textures;
  }
  disposeMainTextures() {
    for (const texture of this.textures) {
      if (texture !== Splats.emptyTexture) {
        disposeDataTexture(texture);
      }
    }
    this.textures = [Splats.emptyTexture, Splats.emptyTexture];
  }
  getShTextures() {
    for (const key of SH_TEXTURE_KEYS) {
      this.shTextures[key] = this.ensureShTexture(key, this.shTextures[key]);
    }
    return this.shTextures;
  }
  ensureShTexture(key, current) {
    if (current) {
      if (this.needsUpdate) current.needsUpdate = true;
      return current;
    }
    const data = this.splatExtra[key];
    if (!data) return undefined;
    const stride = key === "shLabels" ? 1 : 4;
    const { width, height, depth, maxSplats } = getTextureSize(
      key === "shLabels" ? this.maxSplats : Math.max(1, data.length / stride),
    );
    let padded = data;
    if (data.length < maxSplats * stride) {
      padded = new Uint32Array(maxSplats * stride);
      padded.set(data);
      this.splatExtra[key] = padded;
    }
    return newUintArrayTexture(
      padded,
      width,
      height,
      depth,
      stride === 1 ? THREE.RedIntegerFormat : THREE.RGBAIntegerFormat,
    );
  }
  static emptyTexture = newUintArrayTexture(new Uint32Array(4), 1, 1, 1);
}
function newUintArrayTexture(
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
  texture.needsUpdate = true;
  return texture;
}
function decodeSplatSh(extra, index, degree, label, palette) {
  const count = degree * (degree + 2);
  const result = new Array(count);
  const rgb = [0, 0, 0];
  const base = index * 4;
  for (let coefficient = 0; coefficient < count; coefficient += 1) {
    const data = extra[SH_KEYS[coefficient >> 2]];
    const word = palette
      ? palette.word(label, coefficient)
      : (data?.[base + (coefficient & 3)] ?? 0);
    decodeShRgbToArray(word, rgb);
    result[coefficient] = new THREE.Color(rgb[0], rgb[1], rgb[2]);
  }
  return result;
}
