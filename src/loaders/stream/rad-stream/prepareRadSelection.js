import {
  RAD_PAGE_SIZE,
  SPLAT_BOUNDS_BLOCK_SIZE,
} from "../../../data/defines.js";
import { packRadIndices, radIndexWordCount } from "../../../data/radIndices.js";
import { resetSplatBounds, unionSplatBounds } from "../../../data/splatData.js";
/** Index and fade arrays of cuts sent for preparation. */
export function selectionIndexBytes(sources = []) {
  return sources.reduce(
    (bytes, cut) =>
      bytes +
      cut.indices.buffer.byteLength +
      cut.chunkEnds.buffer.byteLength +
      (cut.fades?.buffer.byteLength ?? 0),
    0,
  );
}
/** Temporary bytes of preparing these cuts for pool snapshots, per cut kept. */
export function preparationRequestBytes(sources, pools, cutsPerInput) {
  let bytes = selectionIndexBytes(sources);
  for (const pool of pools) {
    const count = pool.ranges.reduce(
      (sum, range) => sum + range.end - range.start,
      0,
    );
    const inputs = new Set(pool.ranges.map((range) => range.input)).size;
    bytes +=
      pool.opacityBlocks.byteLength +
      pool.opacityBlocks.length * 2 + // One selection bit per source.
      pool.pageCount * 9 + // Current/final page counts and dirty flags.
      (count * (pool.sortIndices ? 8 : 4) +
        4 * (Math.ceil(count / 2) + inputs * radIndexWordCount(1)) +
        inputs * 48) *
        cutsPerInput; // Indices and bounds per cut.
  }
  return bytes;
}
export function radSelectionResult(selection, pools = [], fade = false) {
  return {
    selectionId: selection.selectionId,
    hasSelectedSplats: selection.hasSelectedSplats,
    pools,
    fade,
  };
}
/** The scheduler snapshots and pins resident pages before dispatching this work. */
export function prepareRadSelection({ selection, pools }, chunks) {
  const sources = new Map(selection.sources.map((cut) => [cut.source, cut]));
  const changed = new Set();
  const { changedChunks } = selection;
  for (let i = 0; i < changedChunks.length; i += 2)
    changed.add(chunks.get(changedChunks[i])?.get(changedChunks[i + 1]));
  const fade = selection.sources.some((cut) => cut.fades);
  return radSelectionResult(
    selection,
    pools.map((pool) => preparePool(sources, fade, pool, chunks, changed)),
    fade,
  );
}
/** Rebuild affected views after relocating a settled cut between pools. */
export function prepareRadMerge({ sources, pools }, chunks) {
  const cuts = new Map(sources.map((cut) => [cut.source, cut]));
  return pools.map((pool) => preparePool(cuts, false, pool, chunks));
}
function emptyCut() {
  const centerOnlyBoundingBox = new Float32Array(6);
  const boundingBox = new Float32Array(6);
  resetSplatBounds(centerOnlyBoundingBox);
  resetSplatBounds(boundingBox);
  return {
    count: 0,
    pages: [],
    changedPages: 0,
    centerOnlyBoundingBox,
    boundingBox,
  };
}
function packCut(cut, indices, sortIndices) {
  return {
    pages: cut.pages,
    changedPages: cut.changedPages,
    count: indices.length,
    packedIndices: packRadIndices(indices),
    sortIndices: sortIndices
      ? { values: indices, snapshot: new Blob([indices]) }
      : undefined,
    centerOnlyBoundingBox: cut.centerOnlyBoundingBox,
    boundingBox: cut.boundingBox,
  };
}
function preparePool(
  sources,
  fading,
  { pageCount, opacityBlocks, ranges, sortIndices },
  chunks,
  changed,
) {
  // Each page belongs to one input, whose view draws only that input's records.
  const cuts = new Map();
  const pageCuts = new Array(pageCount);
  // Each opacity word stores sixteen groups, while a selection word holds 32 bits.
  const selectedWords = new Uint32Array(opacityBlocks.length / 2);
  const selectedPages = new Uint32Array(pageCount);
  const finalSelectedPages = fading ? new Uint32Array(pageCount) : undefined;
  const dirtyLayers = new Uint8Array(pageCount);
  // Flags record current (1) and post-fade (2) block membership.
  const blockFlags = new Uint8Array(
    (opacityBlocks.length * 16) / SPLAT_BOUNDS_BLOCK_SIZE,
  );
  let fadeKinds = 0;
  for (const { start, end, slot, chunkIndex, sourceBase, input } of ranges) {
    const chunk = chunks.get(input)?.get(chunkIndex);
    if (!chunk) throw new Error("RAD selection references a retired chunk");
    const { sourceToStorage: order, boundsBlocks } = chunk;
    const { indices, fades } = sources.get(input);
    let cut = cuts.get(input);
    if (!cut) {
      cut = { ...emptyCut(), final: fading && emptyCut() };
      cuts.set(input, cut);
    }
    pageCuts[slot] = cut;
    cut.count += end - start;
    const pageStart = slot * RAD_PAGE_SIZE;
    selectedPages[slot] = end - start;
    const selectedBlocks = [];
    let pageFades = 0;
    for (let index = start; index < end; index++) {
      const source = pageStart + order[indices[index] - sourceBase];
      const fade = fades?.[index] ?? 0;
      selectedWords[source >>> 5] |= 1 << (source & 31);
      const block = Math.floor(source / SPLAT_BOUNDS_BLOCK_SIZE);
      if (!blockFlags[block]) {
        blockFlags[block] = 1;
        selectedBlocks.push(block);
      }
      pageFades |= fade;
      const word = source >>> 4;
      const shift = (source & 15) * 2;
      if (((opacityBlocks[word] >>> shift) & 3) !== fade + 1) {
        opacityBlocks[word] =
          (opacityBlocks[word] & ~(3 << shift)) | ((fade + 1) << shift);
        dirtyLayers[slot] = 1;
      }
      if (cut.final && fade !== 2) {
        cut.final.count++;
        blockFlags[block] |= 2;
        finalSelectedPages[slot]++;
      }
    }
    fadeKinds |= pageFades;
    // Incoming points change the fade union; outgoing points leave only at fade completion.
    if (fades ? pageFades & 1 : changed?.has(chunk))
      cut.changedPages |= 1 << slot;
    // Merge once per selected block, keeping bounds work out of the per-node loop.
    const blockBase = pageStart / SPLAT_BOUNDS_BLOCK_SIZE;
    for (const block of selectedBlocks) {
      const boundsOffset = (block - blockBase) * 12;
      unionSplatBounds(cut.centerOnlyBoundingBox, boundsBlocks, boundsOffset);
      unionSplatBounds(cut.boundingBox, boundsBlocks, boundsOffset + 6);
      if (cut.final && blockFlags[block] & 2) {
        unionSplatBounds(
          cut.final.centerOnlyBoundingBox,
          boundsBlocks,
          boundsOffset,
        );
        unionSplatBounds(cut.final.boundingBox, boundsBlocks, boundsOffset + 6);
      }
    }
  }
  for (const cut of cuts.values()) {
    cut.indices = new Uint32Array(cut.count);
    cut.offset = 0;
  }
  // Enumerate selected bits in Morton storage order without sorting the cut.
  for (let slot = 0; slot < pageCount; slot++) {
    const cut = pageCuts[slot];
    if (!cut || !selectedPages[slot]) continue;
    cut.pages.push([slot, selectedPages[slot]]);
    if (cut.final && finalSelectedPages[slot])
      cut.final.pages.push([slot, finalSelectedPages[slot]]);
    const firstWord = (slot * RAD_PAGE_SIZE) / 32;
    for (let word = firstWord; word < firstWord + RAD_PAGE_SIZE / 32; word++) {
      let bits = selectedWords[word];
      while (bits) {
        const source = word * 32 + 31 - Math.clz32(bits & -bits);
        cut.indices[cut.offset++] = source;
        bits &= bits - 1;
      }
    }
  }
  return {
    cuts: Array.from(cuts, ([input, cut]) => {
      const { indices, final } = cut;
      let finalCut;
      if (final && final.count < cut.count) {
        // The post-fade cut is a subset of the sorted target; omit outgoing group 3.
        const finalIndices = new Uint32Array(final.count);
        let offset = 0;
        for (let index = 0; index < indices.length; index++) {
          const source = indices[index];
          const group =
            (opacityBlocks[source >>> 4] >>> ((source & 15) * 2)) & 3;
          if (group !== 3) finalIndices[offset++] = source;
        }
        finalCut = packCut(final, finalIndices, sortIndices);
      }
      return { input, ...packCut(cut, indices, sortIndices), final: finalCut };
    }),
    selectedPages,
    finalSelectedPages: fadeKinds & 2 ? finalSelectedPages : undefined,
    opacityBlocks,
    dirtyLayers,
    fadeKinds,
  };
}
