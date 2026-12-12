import type { Box3 } from "three";
import { IndexedSplats } from "./IndexedSplats.js";
import type {
  ReorderedSplatResult,
  SplatBlindField,
  SplatExtra,
} from "./defines.js";
import type { RaycastRangeCallback, SplatRaycastQuery } from "./raycast.js";
import type { ShPalette } from "./shPalette.js";

export type SogRegionSplatsOptions = {
  capacity: number;
  numSh: number;
  palette?: ShPalette;
  blindFields?: SplatBlindField[][];
  extra?: unknown;
  sceneExtra?: unknown;
};

export declare function regionUploadBytes(
  source: SogRegionSplats | undefined,
  capacity: number,
  start: number,
  count: number,
  numSh: number,
  extra: SplatExtra,
): number;
export declare function sogBatchAllocationSize(count: number): number;
export declare function sogBatchTextureLayout(count: number): {
  capacity: number;
  layerSize: number;
};
/** Independently visible regions in fixed source slots. */
export declare class SogRegionSplats extends IndexedSplats {
  private readonly activeRanges;
  private indicesDirty;
  private boundsDirty;
  private readonly regionBounds;
  constructor(options: SogRegionSplatsOptions);
  write(start: number, fileStart: number, data: ReorderedSplatResult): void;
  setOpacity(
    start: number,
    count: number,
    opacity: number,
  ):
    | {
        visibilityChanged: boolean;
      }
    | undefined;
  /** The batch hides the region before releasing its slot. */
  release(start: number): void;
  getBoundingBox(centersOnly?: boolean, target?: Box3): Box3;
  getByteLength(): number;
  protected forEachRaycastRange(
    query: SplatRaycastQuery,
    callback: RaycastRangeCallback,
  ): void;
  protected getSourceIndex(index: number): number;
  protected ensureIndices(): void;
  dispose(): void;
}
