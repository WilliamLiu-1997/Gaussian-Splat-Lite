import type {
  Color,
  LoadingManager,
  Matrix4,
  Quaternion,
  Vector3,
} from "three";
import type { IndexedSplats } from "../../data/IndexedSplats.js";
import type { SplatRequestOptions } from "../loadTypes.js";
export declare const mobileStreamBudgets:
  | {
      splatBudget: number;
      maxResidentCpuBytes: number;
      maxResidentGpuBytes: number;
    }
  | undefined;

export type StreamRequestOptions = SplatRequestOptions & {
  manager?: LoadingManager;
};
/** Values are in the input's own coordinates and are reused between calls. */
export type StreamSplatCallback = (
  index: number,
  center: Vector3,
  scales: Vector3,
  quaternion: Quaternion,
  opacity: number,
  color: Color,
  sourceId: number,
) => void;
export type StreamSchedulerEvents = {
  sourceadded: { sourceId: number };
  sourceremoved: { sourceId: number };
  dispose: object;
};
export type StreamSchedulerOptions = {
  /** Initial Splat budget. Defaults to 1.5M on mobile and 2.5M on desktop. Update scheduler.splatBudget at runtime. */
  splatBudget?: number;
  /** Effective distance multiplier directly behind a camera; defaults to 5. Must be finite and at least 1. */
  lodBehindPenalty?: number;
  /** Maximum decoded and stored SH degree, fixed at construction. Range and default: 0–4 / 4 for SOG and LCC2, 0–3 / 3 for RAD. */
  maxSh?: number;
  /** Milliseconds to retain unused streaming data for reuse. Defaults to 0. */
  cooldownMs?: number;
  fadeDurationMs?: number;
  /** Maximum simultaneous downloads/decodes; defaults to 4. */
  maxConcurrentLoads?: number;
  onChange?: () => void;
  onError?: (error: unknown, url: string) => void;
};
export type StreamStats = {
  visibleSplats: number;
  visibleMeshes: number;
  residentMeshes: number;
  /** Decoded chunks, including cached chunks that are not currently drawn. */
  residentChunks: number;
  /** Estimated CPU cache, excluding pending copies and worker heap overhead. */
  residentCpuBytes: number;
  /** Estimated GPU storage for resident streaming data; excludes renderer buffers. */
  residentGpuBytes: number;
  /** Sum of residentCpuBytes and residentGpuBytes. */
  residentBytes: number;
  /** Estimated in-flight or ready copies awaiting publication into source storage. */
  pendingBytes: number;
  loadingChunks: number;
  /** Ready share of the current view's requested detail, from 0 to 1. Changes with the view. */
  loadProgress: number;
  downloadedBytes: number;
  peakWasmMemoryBytes: number;
};
/** Validate an input's model-to-group transform. */
export declare function checkStreamTransform<T extends Matrix4>(
  transform: T,
): T;
export declare function positiveInteger(value: number, name: string): number;
export declare function checkLodBehindPenalty(value: number): number;
export declare function streamSettings(
  options: StreamSchedulerOptions,
  maxShDegree: 3 | 4,
): {
  splatBudget: number;
  lodBehindPenalty: number;
  maxSh: number;
  cooldownMs: number;
  fadeDurationMs: number;
  maxConcurrentLoads: number;
};
/** Format errors are permanent; transient failures retry with capped backoff. */
export declare function streamRetryAt(error: unknown, failures: number): number;
export declare function forEachStreamSplat(
  batches: [number, { source: IndexedSplats }][],
  callback: StreamSplatCallback,
  step: number,
): void;
export declare function rollbackStreamSource(
  scheduler: { removeSource(id: number): boolean },
  id: number,
): void;
export declare function notifyStreamChange(
  options: StreamSchedulerOptions,
): void;
export declare function notifyStreamError(
  options: StreamSchedulerOptions,
  error: unknown,
  url: string,
): void;
