import type * as THREE from "three";
import type { GaussianSplatCompatibleRenderer } from "../rendering/rendererUtils.js";
import type { SplatBlindField, SplatBlindTexture } from "./defines.js";

export declare function makeTexture(
  data: Uint32Array,
  width: number,
  height: number,
  depth: number,
  format?: THREE.PixelFormat,
): THREE.DataArrayTexture;
export declare class IndexedTextures {
  readonly capacity: number;
  readonly layerSize: number;
  readonly indexedSh: boolean;
  readonly shLayout: THREE.Vector4;
  readonly recordCount: number;
  shOffset(slot: number, block: number): number;
  shWord(slot: number, coefficient: number): number;
  readonly arrays: Uint32Array[];
  readonly textures: THREE.DataArrayTexture[];
  readonly centers?: Float32Array;
  readonly blind?: SplatBlindTexture[];
  readonly blindTexture?: THREE.DataArrayTexture;
  constructor(
    capacity: number,
    layerSize: number,
    numSh: number,
    indexedSh: boolean,
    blindFields: SplatBlindField[][],
    deferAllocation: boolean,
  );
  allocateTexture(array: Uint32Array): THREE.DataArrayTexture;
  write(
    start: number,
    count: number,
    allocation: number,
    arrays: Uint32Array[],
    textures?: { first: number; end: number },
  ): boolean;
  writeBlind(
    start: number,
    count: number,
    allocation: number,
    blind: SplatBlindTexture[],
  ): void;
  get pendingUploadBytes(): number;
  getUploadBytes(firstLayer: number, lastLayer: number): number;
  uploadPending(renderer: GaussianSplatCompatibleRenderer): void;
  dispose(): void;
}
