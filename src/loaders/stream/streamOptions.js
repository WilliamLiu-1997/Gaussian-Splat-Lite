import { checkSplatStep } from "../../data/splatData.js";
import { retryDelay } from "../../runtime/retry.js";

const nav = globalThis.navigator;
export const mobileStreamBudgets =
  nav &&
  (/Android|iPhone|iPad|iPod/i.test(nav.userAgent) ||
    (nav.platform === "MacIntel" && nav.maxTouchPoints > 1))
    ? {
        splatBudget: 1_500_000,
        maxResidentCpuBytes: 512 * 1024 * 1024,
        maxResidentGpuBytes: 256 * 1024 * 1024,
      }
    : undefined;

/** Validate an input's model-to-group transform. */
export function checkStreamTransform(transform) {
  if (
    !transform?.isMatrix4 ||
    !transform.elements.every(Number.isFinite) ||
    transform.determinant() === 0
  )
    throw new Error("source.transform must be a finite, invertible Matrix4");
  return transform;
}
export function positiveInteger(value, name) {
  if (!Number.isSafeInteger(value) || value <= 0)
    throw new Error(`${name} must be a positive safe integer`);
  return value;
}
export function checkLodBehindPenalty(value) {
  if (!Number.isFinite(value) || value < 1)
    throw new Error("lodBehindPenalty must be finite and at least 1");
  return value;
}
export function streamSettings(options, maxShDegree) {
  const splatBudget = positiveInteger(
    options.splatBudget ?? mobileStreamBudgets?.splatBudget ?? 2_500_000,
    "splatBudget",
  );
  const maxSh = options.maxSh ?? maxShDegree;
  if (!Number.isInteger(maxSh) || maxSh < 0 || maxSh > maxShDegree)
    throw new Error(`maxSh must be an integer between 0 and ${maxShDegree}`);
  const cooldownMs = options.cooldownMs ?? 0;
  if (!Number.isFinite(cooldownMs) || cooldownMs < 0)
    throw new Error("cooldownMs must be finite and nonnegative");
  const fadeDurationMs = options.fadeDurationMs ?? 200;
  if (!Number.isFinite(fadeDurationMs) || fadeDurationMs < 0)
    throw new Error("fadeDurationMs must be finite and nonnegative");
  const maxConcurrentLoads = positiveInteger(
    options.maxConcurrentLoads ?? 4,
    "maxConcurrentLoads",
  );
  return {
    splatBudget,
    lodBehindPenalty: checkLodBehindPenalty(options.lodBehindPenalty ?? 5),
    maxSh,
    cooldownMs,
    fadeDurationMs,
    maxConcurrentLoads,
  };
}
/** Format errors are permanent; transient failures retry with capped backoff. */
export function streamRetryAt(error, failures) {
  const failure = error;
  if (failure?.fatal) return Number.POSITIVE_INFINITY;
  const message = error instanceof Error ? error.message : String(error);
  const status = /\bHTTP (\d{3})\b/.exec(message)?.[1];
  const retryable = status
    ? [408, 425, 429].includes(Number(status)) || Number(status) >= 500
    : error instanceof TypeError ||
      (error instanceof Error && error.name === "NetworkError");
  const workerLost =
    error instanceof Error && error.name === "WorkerTerminatedError";
  return retryable || workerLost
    ? performance.now() + retryDelay(failures)
    : Number.POSITIVE_INFINITY;
}
export function forEachStreamSplat(batches, callback, step) {
  checkSplatStep(step);
  let start = 0;
  for (const [sourceId, batch] of batches) {
    start = batch.source.forEachSplatFrom(
      (index, center, scales, quaternion, opacity, color) =>
        callback(index, center, scales, quaternion, opacity, color, sourceId),
      step,
      start,
    );
  }
}

/** Preserve the addition error if a removal listener throws during rollback. */
export function rollbackStreamSource(scheduler, id) {
  try {
    scheduler.removeSource(id);
  } catch (error) {
    console.error("Stream source rollback failed", error);
  }
}
export function notifyStreamChange(options) {
  try {
    options.onChange?.();
  } catch (error) {
    console.error("Stream onChange failed", error);
  }
}
export function notifyStreamError(options, error, url) {
  try {
    if (options.onError) options.onError(error, url);
    else console.error("Streaming load failed", url, error);
  } catch (callbackError) {
    console.error("Stream onError failed", callbackError);
  }
}
