import * as THREE from "three";
import { StorageArrayTexture } from "three/webgpu";
import { N } from "../tsl/shaderUtils.js";
export function makeStorageTexture(format = THREE.RGBAIntegerFormat) {
  const texture = new StorageArrayTexture(1, 1, 1);
  texture.format = format;
  texture.type = THREE.UnsignedIntType;
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  return texture;
}
const cacheTexCoord = N.Fn(([index, size]) => {
  const value = N.uint(index);
  const row = value.shiftRight(size.w).toVar();
  const layer = N.uint(0).toVar();
  N.If(size.z.greaterThan(N.uint(1)), () => {
    layer.assign(row.div(size.y));
  });
  // Integer addressing stays exact above 2^24 entries; mono-layer caches need
  // no division. The fourth size component holds log2(width).
  return N.ivec3(
    value.bitAnd(size.x.sub(N.uint(1))),
    row.sub(layer.mul(size.y)),
    layer,
  );
}).setLayout({
  name: "gslCacheTexCoord",
  type: "ivec3",
  inputs: [
    { name: "index", type: "uint" },
    { name: "size", type: "uvec4" },
  ],
});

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

  resize(size) {
    for (const texture of this.textures)
      texture.setSize(size.width, size.height, size.depth);
    this.size.set(size.width, size.height, size.depth, Math.log2(size.width));
  }

  coord(index) {
    return cacheTexCoord(index, this.dimensions).toVar();
  }

  dispose() {
    for (const texture of this.textures) texture.dispose();
  }
}
