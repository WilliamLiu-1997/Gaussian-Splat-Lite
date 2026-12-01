import { lowerBound } from "../../../data/splatData.js";
import { prepareRadFade } from "./radFade.js";
import { radChunkIndex } from "./radLod.js";
const EMPTY_INDICES = new Uint32Array(0);

function chunkEnds(meta, indices) {
  const ends = [];
  for (let start = 0; start < indices.length; ) {
    const chunk = radChunkIndex(meta, indices[start]);
    const { base, count } = meta.chunks[chunk];
    start = lowerBound(indices, base + count);
    ends.push(chunk, start);
  }
  return Uint32Array.from(ends);
}
/** Worker-owned cuts. Requests pin the baseline, displayed and waiting cuts;
 * at most those three plus the new result survive. Replies copy cached buffers. */
export class RadSelectionState {
  constructor() {
    this.cuts = new Map();
    this.nextId = 1;
  }
  /** Copy local file indices for relocation without changing the selection ID. */
  snapshot(id, metaBySource) {
    const cut = this.cuts.get(id);
    if (!cut) throw new Error("RAD: displayed selection is unavailable");
    return Array.from(cut, ([source, indices]) => ({
      source,
      indices: indices.slice(),
      chunkEnds: chunkEnds(metaBySource.get(source), indices),
    }));
  }
  /** Remove only this source; surviving cuts keep their local addresses. */
  removeSource(source) {
    for (const cut of this.cuts.values()) cut.delete(source);
  }
  get byteLength() {
    let bytes = 0;
    for (const cut of this.cuts.values())
      for (const indices of cut.values()) bytes += indices.byteLength;
    return bytes;
  }
  prepare(
    metaBySource,
    selected,
    { previousId = 0, displayedId = 0, readyId = 0, fade = false },
  ) {
    const previous = previousId ? this.cuts.get(previousId) : new Map();
    if (
      !previous ||
      (displayedId && !this.cuts.has(displayedId)) ||
      (readyId && !this.cuts.has(readyId))
    )
      throw new Error("RAD: selection baseline is unavailable");
    // The baseline may still be preparing. Keep the displayed cut for cancellation
    // and the waiting cut for publication while traversal is in flight.
    for (const id of this.cuts.keys()) {
      if (id !== previousId && id !== displayedId && id !== readyId)
        this.cuts.delete(id);
    }
    const changed = [];
    const sources = selected.sources.map(({ source, indices }) => {
      const transition = prepareRadFade(
        metaBySource.get(source),
        previous.get(source) ?? EMPTY_INDICES,
        indices,
        fade,
      );
      for (const chunk of transition.changedChunks) changed.push(source, chunk);
      return transition.fade
        ? { source, ...transition.fade }
        : { source, indices };
    });
    let selectionId = previousId;
    if (changed.length) {
      selectionId = this.nextId++;
      this.cuts.set(
        selectionId,
        new Map(
          selected.sources.map(({ source, indices }) => [source, indices]),
        ),
      );
      // Preserve cached cuts when transferring the complete result.
      for (const cut of sources) {
        cut.chunkEnds = chunkEnds(metaBySource.get(cut.source), cut.indices);
        if (!cut.fades) cut.indices = cut.indices.slice();
      }
    }
    return {
      ...selected,
      selectionId,
      hasSelectedSplats: selected.sources.some((cut) => cut.indices.length > 0),
      sources: changed.length ? sources : [],
      changedChunks: Uint32Array.from(changed),
      retainedBytes: this.byteLength,
    };
  }
}
