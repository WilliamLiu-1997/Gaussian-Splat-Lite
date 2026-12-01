let nextSortDataId = 0;
/**
 * A buffer handed to a sort worker: the XYZ of one block, or the selected
 * indices of a RAD view. The worker that takes `data` owns it until it returns it.
 */
export function createSortData(data, keep = true) {
  return {
    id: nextSortDataId++,
    // Native WebGPU sorts on the GPU and keeps no CPU copy.
    data: keep ? data : undefined,
    bytes: data?.byteLength ?? 0,
    // Caches: the one whose worker holds `data`, and those holding copies.
    owner: undefined,
    borrowers: undefined,
  };
}
/** A buffer still counts while it belongs to a sort worker. */
export function sortDataBytes(sortData) {
  return sortData?.data ? sortData.bytes : 0;
}
/** XYZ of packed records, NaN for removed ones, after a sort worker lost its copy. */
export function unpackSortCenters([first, second], start, count) {
  const packed = new Float32Array(first.buffer, first.byteOffset, first.length);
  const centers = new Float32Array(count * 3);
  for (let index = 0; index < count; index++) {
    const source = (start + index) * 4;
    if (
      second[source + 1] >>> 16 === 0xfc00 &&
      second[source + 2] === 0xfc00fc00
    ) {
      centers.fill(Number.NaN, index * 3, index * 3 + 3);
      continue;
    }
    centers[index * 3] = packed[source];
    centers[index * 3 + 1] = packed[source + 1];
    centers[index * 3 + 2] = packed[source + 2];
  }
  return centers;
}
