import type { RadPreparedSelection } from "../../../data/RadPagedSplats.js";
import type { RadDisplay } from "./RadDisplay.js";
import type { RadPage, RadPagePool } from "./RadPagePools.js";
import type { RadStreamBatch } from "./RadStreamBatch.js";
import type { RadStreamLoader } from "./RadStreamLoader.js";
import type { RadChunkedCut } from "./radLod.js";

type Plan = {
  drops: RadPage[];
  from: RadPagePool;
  pools: RadPagePool[];
  moves: { page: RadPage; pool: RadPagePool; slot: number }[];
};
export declare function planConsolidation(
  pools: Iterable<RadPagePool>,
  inUse: (page: RadPage) => boolean,
  canMove: boolean,
): Plan | undefined;
export declare class RadPoolMerge {
  private readonly display;
  readonly pools: RadPagePool[];
  bytes: number;
  cancelled: boolean;
  result?: RadPreparedSelection[];
  constructor(plan: Plan, display: RadDisplay, views: Iterable<RadStreamBatch>);
  request(
    sources: RadChunkedCut[],
  ): Parameters<RadStreamLoader["prepareMerge"]>[0];
  copy(): boolean;
  publish(): void;
}
export {};
