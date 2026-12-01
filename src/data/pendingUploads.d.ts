import type * as THREE from "three";
import type { IndexedSplats } from "./IndexedSplats.js";
import type { ShPalette } from "./shPalette.js";
/**
 * Streaming groups list sources and shared palettes awaiting upload. The Splat
 * renderer finds the list while walking the scene and uploads before drawing,
 * so storage reaches the GPU when written rather than on first display.
 */
export declare const PENDING_UPLOADS: unique symbol;
export declare const MAX_PENDING_UPLOAD_BYTES: number;
/** Upload budget until the scheduler's dirty layers are submitted. */
export declare class PendingUploads extends Set<IndexedSplats | ShPalette> {
  keepSortCenters?: boolean;
  private readonly maxBytes;
  constructor(group: THREE.Object3D, maxBytes?: number);
  discardSortCenters(): void;
  get byteLength(): number;
  canAdd(bytes: number): boolean;
}
