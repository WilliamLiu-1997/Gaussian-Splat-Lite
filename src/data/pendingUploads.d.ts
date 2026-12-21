import type * as THREE from "three";
import type { GaussianSplatCompatibleRenderer } from "../rendering/rendererUtils.js";
import type { IndexedSplats } from "./IndexedSplats.js";
import type { ShPalette } from "./shPalette.js";
/**
 * Streaming groups list sources and shared palettes awaiting upload. The Splat
 * renderer finds the list while walking the scene and uploads before drawing,
 * so storage reaches the GPU when written rather than on first display.
 */
export declare const PENDING_UPLOADS: unique symbol;
/** Upload budget until the scheduler's dirty layers are submitted. */
export declare class PendingUploads extends Set<IndexedSplats | ShPalette> {
  private renderer?;
  constructor(group: THREE.Object3D);
  upload(renderer: GaussianSplatCompatibleRenderer): void;
  get byteLength(): number;
  get remainingBytes(): number;
  canAdd(bytes: number): boolean;
}
