import * as THREE from "three";
import {
  getBlindLayerUpdates,
  getBlindTextureLayout,
  getBlindUploadBytes,
} from "./blindData.js";
import { SPLAT_TEX_WIDTH } from "./defines.js";
import { createSplatTextureArrays } from "./splatData.js";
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
    const texture = makeTexture(
      array,
      SPLAT_TEX_WIDTH,
      this.layerSize / SPLAT_TEX_WIDTH,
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

  write(start, count, allocation, arrays, textures) {
    const firstLayer = Math.floor(start / this.layerSize);
    const lastLayer = Math.ceil((start + allocation) / this.layerSize);
    const end = textures?.end ?? this.arrays.length;
    for (let index = textures?.first ?? 0; index < end; index++) {
      const target = this.arrays[index];
      const source = arrays[index];
      const stride = target.length / this.capacity;
      if (count) target.set(source.subarray(0, count * stride), start * stride);
      target.fill(0, (start + count) * stride, (start + allocation) * stride);
      for (let layer = firstLayer; layer < lastLayer; layer++)
        this.textures[index].addLayerUpdate(layer);
      this.textures[index].needsUpdate = true;
    }
    return end === this.arrays.length;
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
