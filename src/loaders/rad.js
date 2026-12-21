import { RadDecoder, decode_rad_header } from "gaussian-splat-rs";
import { SH_KEYS } from "../data/splatData.js";
import { getTextureSize } from "../data/textureLayout.js";
import { linkedAbortController } from "../runtime/abort.js";
import { wasmCall, wasmFree } from "../runtime/wasmCall.js";
import { RadSource } from "./rad/RadSource.js";
import { collectRadHeader, getRadChunkSpan } from "./rad/radFormat.js";

export { isRadPrefix } from "./rad/radFormat.js";

import { collectBytes, prefetchOrdered } from "./source.js";

const TEXTURE_KEYS = ["splat0", "splat1", ...SH_KEYS, "shLabels"];
/** Rust validates each page's ranges; check ownership and cycles across pages. */
function validateRadTree(start, count) {
  const owners = new Uint8Array(start.length);
  for (let node = 0; node < start.length; node++) {
    const end = start[node] + count[node];
    for (let child = start[node]; child < end; child++) {
      if (owners[child]) throw new Error("RAD: a child has multiple parents");
      owners[child] = 1;
    }
  }
  const queue = new Uint32Array(start.length);
  let next = 0;
  let end = 0;
  for (let node = 0; node < start.length; node++)
    if (!owners[node]) queue[end++] = node;
  while (next < end) {
    const node = queue[next++];
    for (let child = start[node]; child < start[node] + count[node]; child++)
      queue[end++] = child;
  }
  if (end !== start.length) throw new Error("RAD: tree contains a cycle");
}
// Direct RAD supports through SH3. Allocate each pair together, including when
// trimming away parent nodes, so uploading the two planes needs no extra copy.
function allocateSh3(result, capacity) {
  const words = capacity * 4;
  for (let i = 0; i < 2; i++) {
    const data = new Uint32Array(words * 2);
    for (let plane = 0; plane < 2; plane++) {
      const key = SH_KEYS[i + 2 * plane];
      const block = data.subarray(plane * words, (plane + 1) * words);
      if (result[key]) block.set(result[key].subarray(0, words));
      result[key] = block;
    }
  }
}
function createRadOutput(numSplats, hasLod, directSh3) {
  const capacity = getTextureSize(numSplats, directSh3 ? 128 : 256).maxSplats;
  const result = {
    numSplats: 0,
    splat0: new Uint32Array(capacity * 4),
    splat1: new Uint32Array(capacity * 4),
    sourceIds: hasLod ? new Uint32Array(numSplats) : undefined,
  };
  if (directSh3) allocateSh3(result, capacity);
  return result;
}
/** Copy one chunk without retaining its arrays across reads. */
function copyRadChunk(result, chunk, offset) {
  let output = offset;
  const { childCount } = chunk;
  for (const key of TEXTURE_KEYS) {
    const source = chunk[key];
    if (!source?.length) continue;
    const stride = key === "shLabels" ? 1 : 4;
    result[key] ??= new Uint32Array((result.splat0.length / 4) * stride);
    const target = result[key];
    if (!childCount) {
      target.set(source.subarray(0, chunk.numSplats * stride), output * stride);
      continue;
    }
    let out = output;
    for (let i = 0; i < chunk.numSplats; i++) {
      if (childCount[i]) continue;
      for (let word = 0; word < stride; word++)
        target[out * stride + word] = source[i * stride + word];
      out++;
    }
  }
  if (!childCount) return output + chunk.numSplats;
  for (let i = 0; i < chunk.numSplats; i++) {
    if (childCount[i]) continue;
    result.sourceIds[output] = chunk.base + i;
    output++;
  }
  return output;
}
/** Replace oversized buffers; subarray views would retain the full allocation. */
function trimRadOutput(result, numSplats) {
  const capacity = getTextureSize(
    numSplats,
    result.shBlock2 ? 128 : 256,
  ).maxSplats;
  if (result.shBlock2 && result.shBlock2.length !== capacity * 4)
    allocateSh3(result, capacity);
  result.numSplats = numSplats;
  for (const key of TEXTURE_KEYS) {
    const array = result[key];
    const stride = key === "shLabels" ? 1 : 4;
    if (array && array.length !== capacity * stride)
      result[key] = array.slice(0, capacity * stride);
  }
  if (result.sourceIds && result.sourceIds.length !== numSplats)
    result.sourceIds = result.sourceIds.slice(0, numSplats);
  return result;
}
/** Complete-file RAD decode with validated chunk coverage and LOD trees. */
export async function loadRad(args) {
  const request = linkedAbortController(args.signal);
  const { signal } = request;
  let source;
  let decoder;
  let parsedHeader;
  const validateHeader = (bytes) => {
    parsedHeader = wasmCall(() => decode_rad_header(bytes));
    return parsedHeader;
  };
  let { file, fileBytes } = args;
  let loaded = 0;
  let total = fileBytes?.byteLength ?? file?.size ?? 0;
  const report = (bytes) =>
    args.sendStatus({
      loaded: loaded + bytes,
      total: loaded + bytes > total ? 0 : total,
    });
  try {
    signal.throwIfAborted();
    if (args.readChunk) {
      const buffered = await collectBytes(
        args.readChunk,
        Number.POSITIVE_INFINITY,
        (bytes) => {
          loaded += bytes;
          report(0);
        },
        signal,
        collectRadHeader(validateHeader),
      );
      file = new Blob(buffered.chunks);
      fileBytes = undefined;
    } else if (file || fileBytes) {
      loaded = total;
      report(0);
    }
    source = new RadSource(
      {
        url: args.url,
        file,
        fileBytes,
        baseUrl: args.baseUrl,
        requestHeader: args.requestHeader,
        withCredentials: args.withCredentials,
        resolveFile: args.resolveFile,
        resolveAsset: args.resolveAsset,
        onProgress: report,
        validateHeader,
      },
      true,
    );
    const header =
      parsedHeader ?? validateHeader(await source.readHeader(signal));
    if (args.url) {
      total =
        header.chunksStart +
        header.meta.chunks.reduce((sum, chunk) => sum + chunk.bytes, 0);
      report(source.stats.downloadedBytes);
    }
    const degree = Math.min(header.meta.maxSh ?? 0, args.maxSh);
    decoder = wasmCall(
      () => new RadDecoder(JSON.stringify(header.meta), degree),
    );
    const activeDecoder = decoder;
    const tree = header.meta.lodTree
      ? {
          start: new Uint32Array(header.meta.count),
          count: new Uint16Array(header.meta.count),
        }
      : undefined;
    const result = createRadOutput(
      header.meta.count,
      !!tree,
      degree === 3 && !header.meta.shCodeCount,
    );
    let chunkIndex = 0;
    const input = source;
    // Decode in file order: page zero carries the shared SH palette. Bounded reads
    // of later pages overlap decoding, for both random-access and buffered inputs.
    for await (const bytes of prefetchOrdered(
      header.meta.chunks.length,
      4,
      (index) => input.readChunk(header, index, signal),
      signal,
    )) {
      signal.throwIfAborted();
      const chunk = wasmCall(() => activeDecoder.decode_chunk(bytes));
      if (chunk.shPalette) {
        result.shDegree = chunk.shDegree;
        result.shPalette = chunk.shPalette;
      }
      const expected = getRadChunkSpan(header.meta, chunkIndex++);
      // Rust matches the count to its directory entry; verify the requested page.
      if (chunk.base !== expected.base)
        throw new Error(
          "RAD: decoded chunk does not match its directory entry",
        );
      if (tree) {
        tree.start.set(chunk.childStart, chunk.base);
        tree.count.set(chunk.childCount, chunk.base);
      }
      result.numSplats = copyRadChunk(result, chunk, result.numSplats);
    }
    args.sendStatus({
      loaded: loaded + source.stats.downloadedBytes,
      total: loaded + source.stats.downloadedBytes,
    });
    if (tree) validateRadTree(tree.start, tree.count);
    return trimRadOutput(result, result.numSplats);
  } finally {
    request.controller.abort();
    source?.dispose();
    wasmFree(decoder);
    request.cleanup();
  }
}
