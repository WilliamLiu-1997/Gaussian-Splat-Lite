/**
 * Streaming groups list sources and shared palettes awaiting upload. The Splat
 * renderer finds the list while walking the scene and uploads before drawing,
 * so storage reaches the GPU when written rather than on first display.
 */
export const PENDING_UPLOADS = Symbol("gslPendingUploads");
const MAX_PENDING_UPLOAD_BYTES = 8 * 1024 * 1024;
/** Upload budget until the scheduler's dirty layers are submitted. */
export class PendingUploads extends Set {
  constructor(group) {
    super();
    group[PENDING_UPLOADS] = this;
  }
  upload(renderer) {
    // Dirty layers cover only changes since this renderer's last upload.
    if (this.renderer && this.renderer !== renderer)
      throw new Error("Create a new streaming scheduler for this renderer.");
    if (!this.size) return;
    this.renderer = renderer;
    for (const source of this) source.uploadPending(renderer);
    this.clear();
  }
  get byteLength() {
    let bytes = 0;
    for (const source of this) bytes += source.pendingUploadBytes;
    return bytes;
  }
  get remainingBytes() {
    return MAX_PENDING_UPLOAD_BYTES - this.byteLength;
  }
  canAdd(bytes) {
    if (bytes === 0) return true;
    const pending = this.byteLength;
    // One indivisible oversized write can progress when no uploads are pending.
    return pending === 0 || pending + bytes <= MAX_PENDING_UPLOAD_BYTES;
  }
}
