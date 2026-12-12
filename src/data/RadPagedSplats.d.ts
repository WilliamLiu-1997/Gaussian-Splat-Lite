import { IndexedSplats } from "./IndexedSplats.js";
import type { ReorderedSplatResult } from "./defines.js";
import type { RaycastRangeCallback, SplatRaycastQuery } from "./raycast.js";
import type { ShPalette } from "./shPalette.js";
import type { SortData } from "./sortBlock.js";

type PageTextureRange = { first: number; end: number; complete: boolean };
export type RadPagedSplatsOptions = {
  numSh: number;
  indexedSh?: boolean;
  /** Internal: attach packed textures after their arrays are ready. */
  deferAllocation?: boolean;
};
/** Page ranges in a sorted, source-local cut; used only by RAD streaming. */
export type RadSelectionRange = {
  start: number;
  end: number;
  slot: number;
  chunkIndex: number;
  sourceBase: number;
  /** Input whose view draws this page. */
  input: number;
};
export type RadSelectionSnapshot = {
  pageCount: number;
  /** Sixteen two-bit RAD group IDs per word, in source storage order. */
  opacityBlocks: Uint32Array;
  ranges: RadSelectionRange[];
};
type RadPreparedCut = {
  /** Nonempty pages in ascending storage order. */
  pages: [slot: number, selectedCount: number][];
  /** Pool slots whose selected records differ from the preceding displayed cut. */
  changedPages: number;
  /** Selected storage indices, ascending. The view copies them, then its sort worker takes them. */
  indices: Uint32Array;
  centerOnlyBoundingBox: Float32Array;
  boundingBox: Float32Array;
};
/** One input's records across the pool, plus its post-fade cut when pages fade out. */
export type RadPreparedViewCut = RadPreparedCut & {
  input: number;
  fading: boolean;
  final?: RadPreparedCut;
};
export type RadPreparedSelection = {
  cuts: RadPreparedViewCut[];
  selectedPages: Uint32Array;
  finalSelectedPages?: Uint32Array;
  opacityBlocks: Uint32Array;
  dirtyLayers: Uint8Array;
  fadeKinds: number;
};
/** Eight shared 65,536-record RAD slots, one page per texture array layer. */
export declare class RadPagedSplats extends IndexedSplats {
  readonly pageCount: number;
  private selectedPages;
  private finalSelectedPages?;
  private fadeProgress;
  private fadeKinds;
  constructor(options: RadPagedSplatsOptions);
  /** A page spans one layer of each packed texture, including smaller SH labels. */
  pageTextureRange(slot: number, first?: number): PageTextureRange;
  writePage(
    slot: number,
    fileStart: number,
    data: ReorderedSplatResult,
    range: PageTextureRange,
  ): void;
  releasePage(slot: number): void;
  /** Stage packed textures in a free slot while the original page is displayed. */
  copyPageTextures(
    source: RadPagedSplats,
    previous: number,
    slot: number,
    range: PageTextureRange,
  ): void;
  /** Transfer bounds and file-index maps when the new slot is published. */
  movePageIndex(source: RadPagedSplats, previous: number, slot: number): void;
  /** Remove the displayed cut when its scheduler becomes hidden. */
  clearSelection(): void;
  /** Never transfer live texture storage to the preparation worker. */
  snapshotSelection(ranges: RadSelectionRange[]): RadSelectionSnapshot;
  /** Internal commit of worker-prepared data; views commit each input's cut. */
  commitSelection(prepared: RadPreparedSelection): void;
  /** A normal streaming fade changes only two group coefficients. */
  setFadeProgress(progress: number): boolean;
  isPageSelected(slot: number): boolean;
  /** Complete opacity changes; views remove outgoing records themselves. */
  finishFade(): boolean;
  getByteLength(): number;
  dispose(): void;
}
/**
 * One input's selected records across the shared page pool. Cuts list records
 * in ascending storage order, so picking needs no pool-sized reverse map.
 */
export declare class RadPageView extends IndexedSplats {
  private finalCut?;
  /** @internal The cut's selected storage indices, which the sort worker takes. */
  sortIndices?: SortData<Uint32Array>;
  /** @internal */
  rebuildSortIndices(): Uint32Array;
  private readonly resolveView;
  private readSplat;
  constructor(
    storage: RadPagedSplats,
    palette: ShPalette | undefined,
    resolveView: (index: number) => RadPageView | undefined,
  );
  protected forEachRaycastRange(
    query: SplatRaycastQuery,
    callback: RaycastRangeCallback,
  ): void;
  /** Keep record indices and bounds on the same cut. */
  private commitCut;
  /** Internal commit of worker-prepared data; the caller gives up the arrays. */
  commitSelection(cut: RadPreparedViewCut): boolean;
  /** The worker already removed outgoing records from the final cut. */
  finishFade(): boolean;
  getByteLength(): number;
  dispose(): void;
}
export {};
