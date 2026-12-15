import * as THREE from "three";
import {
  getBlindLayerUpdates,
  getBlindTextureLayout,
  getBlindUploadBytes,
} from "./blindData.js";
import { SPLAT_TEX_WIDTH } from "./defines.js";
import { createSplatTextureArrays, getSplatRecordCount } from "./splatData.js";
import { disposeDataTexture } from "./textureLayout.js";

export function makeTexture(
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

function copyWords(target, offset, source, first, count, allocation) {
  if (count)
    target.set(
      count === source.length ? source : source.subarray(first, first + count),
      offset,
    );
  if (allocation > count) target.fill(0, offset + count, offset + allocation);
}

/** Packed texture layers shared by all views of one streaming allocation. */
export class IndexedTextures {
  constructor(
    capacity,
    layerSize,
    numSh,
    indexedSh,
    blindFields,
    deferAllocation,
  ) {
    this.capacity = capacity;
    this.layerSize = layerSize;
    this.indexedSh = indexedSh;
    this.recordCount = getSplatRecordCount(numSh, indexedSh);
    // Keep all SH rows of a page in one layer per texture for partial uploads.
    this.shRows = indexedSh ? 1 : Math.max(1, numSh - 1);
    const y = this.shRows > 1 ? layerSize / SPLAT_TEX_WIDTH : 0;
    this.shLayout = new THREE.Vector4(y, 0, 2 * y, 0);
    this.arrays = [];
    this.textures = [];
    if (!deferAllocation)
      for (const array of createSplatTextureArrays(capacity, numSh, indexedSh))
        this.allocateTexture(array);
    this.blindGroupCount = blindFields.length;
    if (blindFields.length) {
      const layout = getBlindTextureLayout(
        capacity,
        blindFields.length,
        layerSize,
      );
      const packed = new Uint32Array(layout.maxSplats);
      this.blind = blindFields.map((fields, index) => ({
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
  }

  /** Create one packed texture from its array, which may come from a worker. */
  allocateTexture(array) {
    const sh = this.arrays.length >= 2;
    const texture = makeTexture(
      array,
      SPLAT_TEX_WIDTH,
      (this.layerSize / SPLAT_TEX_WIDTH) * (sh ? this.shRows : 1),
      this.capacity / this.layerSize,
      this.indexedSh && this.arrays.length === 2
        ? THREE.RedIntegerFormat
        : THREE.RGBAIntegerFormat,
    );
    this.arrays.push(array);
    this.textures.push(texture);
    if (this.arrays.length === 1)
      this.centers = new Float32Array(
        array.buffer,
        array.byteOffset,
        array.length,
      );
    return texture;
  }

  shOffset(slot, block) {
    const layer = Math.floor(slot / this.layerSize);
    const offset = (layer * (this.shRows - 1) + (block >> 1)) * this.layerSize;
    return (slot + offset) * 4;
  }

  shWord(slot, coefficient) {
    const block = coefficient >> 2;
    return this.arrays[2 + (block & 1)][
      this.shOffset(slot, block) + (coefficient & 3)
    ];
  }

  write(start, count, allocation, arrays, textures) {
    const { layerSize } = this;
    const firstLayer = Math.floor(start / layerSize);
    const lastLayer = Math.ceil((start + allocation) / layerSize);
    const end = textures?.end ?? this.textures.length;
    for (let index = textures?.first ?? 0; index < end; index++) {
      const texture = this.textures[index];
      const target = texture.image.data;
      if (index >= 2 && this.shRows > 1) {
        for (let layer = firstLayer; layer < lastLayer; layer++) {
          const first = Math.max(start, layer * layerSize);
          const last = Math.min(start + allocation, (layer + 1) * layerSize);
          const used = Math.max(0, Math.min(last, start + count) - first);
          let base = (first + layer * (this.shRows - 1) * layerSize) * 4;
          for (let i = index; i < this.recordCount; i += 2) {
            copyWords(
              target,
              base,
              arrays[i],
              (first - start) * 4,
              used * 4,
              (last - first) * 4,
            );
            base += layerSize * 4;
          }
          texture.addLayerUpdate(layer);
        }
      } else {
        const stride = this.indexedSh && index === 2 ? 1 : 4;
        copyWords(
          target,
          start * stride,
          arrays[index],
          0,
          count * stride,
          allocation * stride,
        );
        for (let layer = firstLayer; layer < lastLayer; layer++)
          texture.addLayerUpdate(layer);
      }
      texture.needsUpdate = true;
    }
    return end === this.textures.length;
  }

  writeBlind(start, count, allocation, blind) {
    const blindTexture = this.blindTexture;
    this.blind.forEach((group, index) => {
      group.data.set(blind[index].data.subarray(0, count), start);
      group.data.fill(0, start + count, start + allocation);
    });
    const { width, height } = blindTexture.image;
    for (const layer of getBlindLayerUpdates(
      this.capacity,
      this.blind.length,
      start,
      allocation,
      width * height,
    ))
      blindTexture.addLayerUpdate(layer);
    blindTexture.needsUpdate = true;
  }

  /** Remaining dirty layers; successful uploads clear them in the renderer. */
  get pendingUploadBytes() {
    let bytes = 0;
    for (const texture of [...this.textures, this.blindTexture])
      if (texture)
        bytes +=
          (texture.layerUpdates.size * texture.image.data.byteLength) /
          texture.image.depth;
    return bytes;
  }
  /** Additional upload bytes for layers in [firstLayer, lastLayer). */
  getUploadBytes(firstLayer, lastLayer) {
    let bytes = 0;
    for (const texture of this.textures)
      for (let layer = firstLayer; layer < lastLayer; layer++)
        if (!texture.layerUpdates.has(layer))
          bytes += texture.image.data.byteLength / texture.image.depth;
    return (
      bytes +
      getBlindUploadBytes(
        this.capacity,
        this.blindGroupCount,
        this.layerSize,
        firstLayer,
        lastLayer,
        this.blindTexture?.layerUpdates,
      )
    );
  }
  /** Allocate empty pool textures and upload written layers before drawing. */
  uploadPending(renderer) {
    for (const texture of [...this.textures, this.blindTexture]) {
      if (texture && (!texture.source.dataReady || texture.layerUpdates.size)) {
        renderer.initTexture(texture);
        texture.source.dataReady = true;
      }
    }
  }

  dispose() {
    // Splats owns the Blind texture.
    for (const texture of this.textures) disposeDataTexture(texture);
  }
}
