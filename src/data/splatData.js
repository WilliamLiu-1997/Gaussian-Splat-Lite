// Each block holds four consecutive RGB coefficients (excluding SH0).
// Band boundaries can fall inside a block: SH2 starts at shBlock0.w, SH4 at shBlock3.w.
export const SH_KEYS = [
  "shBlock0",
  "shBlock1",
  "shBlock2",
  "shBlock3",
  "shBlock4",
  "shBlock5",
];
export const SH_ARRAY_COUNTS = [0, 1, 2, 4, 6];
/** Merge cached min XYZ / max XYZ values without decoding records. */
export function unionSplatBounds(target, source, offset = 0) {
  for (let axis = 0; axis < 3; axis++) {
    target[axis] = Math.min(target[axis], source[offset + axis]);
    target[axis + 3] = Math.max(target[axis + 3], source[offset + axis + 3]);
  }
}
export function resetSplatBounds(bounds) {
  bounds.fill(Number.POSITIVE_INFINITY, 0, 3);
  bounds.fill(Number.NEGATIVE_INFINITY, 3, 6);
}
export function getSplatShDegree(extra) {
  if (extra.shDegree) return extra.shDegree;
  if (!extra.shBlock0) return 0;
  if (!extra.shBlock1) return 1;
  if (!extra.shBlock2 || !extra.shBlock3) return 2;
  return !extra.shBlock4 || !extra.shBlock5 ? 3 : 4;
}
/** Logical records per splat, including SH blocks or a single palette label. */
export function getSplatRecordCount(numSh, indexedSh = false) {
  return indexedSh ? 3 : 2 + SH_ARRAY_COUNTS[numSh];
}
/** Zeroed packed arrays for capacity records, one per texture. */
export function createSplatTextureArrays(capacity, numSh, indexedSh = false) {
  const count = Math.min(4, getSplatRecordCount(numSh, indexedSh));
  const shWords = indexedSh ? 1 : 4 * Math.max(1, numSh - 1);
  return Array.from(
    { length: count },
    (_, index) => new Uint32Array(capacity * (index < 2 ? 4 : shWords)),
  );
}
/** Packed texture storage; capacity includes padding. */
export function getSplatTextureBytes(capacity, numSh, indexedSh = false) {
  return capacity * (indexedSh ? 36 : getSplatRecordCount(numSh) * 16);
}
/** Retained CPU arrays, including extra attribute buffers. */
export function getSplatByteLength(data) {
  let bytes =
    (data.fileIndices?.byteLength ?? 0) +
    (data.storageOrder?.byteLength ?? 0) +
    (data.inputToStorage?.byteLength ?? 0) +
    (data.centerOnlyBoundingBox?.byteLength ?? 0) +
    (data.boundingBox?.byteLength ?? 0) +
    (data.spatialBounds?.byteLength ?? 0);
  for (const array of data.splatArrays) bytes += array.byteLength;
  for (const value of Object.values(data.extra))
    if (ArrayBuffer.isView(value)) bytes += value.byteLength;
  const blindBuffers = new Set(
    (data.extra.blind ?? []).map(({ data }) => data.buffer),
  );
  for (const buffer of blindBuffers) bytes += buffer.byteLength;
  return bytes;
}

/** First sorted index whose value is at least the requested value. */
export function lowerBound(values, value) {
  let low = 0;
  let high = values.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (values[middle] < value) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** Checks forEachSplat() arguments, also where no Splat would be visited. */
export function checkForEachSplatArgs(callback, step) {
  if (typeof callback !== "function")
    throw new TypeError("Expected a callback function");
  if (!Number.isSafeInteger(step) || step < 1)
    throw new RangeError("Expected a positive integer step");
}
