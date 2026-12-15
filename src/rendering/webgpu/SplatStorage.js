import * as THREE from "three";
import { StorageArrayTexture } from "three/webgpu";
import { N, cacheTexCoord } from "../tsl/shaderUtils.js";
export function makeStorageTexture(format = THREE.RGBAIntegerFormat) {
  const texture = new StorageArrayTexture(1, 1, 1);
  texture.format = format;
  texture.type = THREE.UnsignedIntType;
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  return texture;
}
export function store(texture, coord, value) {
  N.storageTexture(texture, coord.xy, value)
    .depth(coord.z)
    .toWriteOnly()
    .toStack();
}

/** Two unsigned-integer array textures addressed by one linear splat index. */
export class SplatStorage {
  constructor() {
    this.textures = [
      makeStorageTexture(),
      makeStorageTexture(THREE.RGIntegerFormat),
    ];
    this.size = new THREE.Vector4(1, 1, 1, 0);
    this.dimensions = N.uniform(this.size, "uvec4");
  }

  resize({ width, height, depth }, views) {
    for (const texture of this.textures)
      texture.setSize(width, height * views, depth);
    this.size.set(width, height, depth, Math.log2(width));
  }

  coord(index) {
    return cacheTexCoord(index, this.dimensions).toVar();
  }

  dispose() {
    for (const texture of this.textures) texture.dispose();
  }
}
