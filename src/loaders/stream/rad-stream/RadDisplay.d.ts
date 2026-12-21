import type {
  RadPreparedSelection,
  RadSelectionSnapshot,
} from "../../../data/RadPagedSplats.js";
import type { RadPage, RadPagePool } from "./RadPagePools.js";
import type { RadStreamScheduler } from "./RadStreamScheduler.js";
import type { RadStreamSelection } from "./radFade.js";
import type { RadChunkedCut } from "./radLod.js";

type ReadyCut = {
  selection: Omit<RadStreamSelection, "wantedChunks" | "touchedChunks">;
  pages: Set<RadPage>;
  reselect: boolean;
};
export declare class RadDisplay {
  ready?: ReadyCut;
  preparation?: { bytes: number; pools: RadPagePool[] };
  current?: {
    selectionId: number;
    pages: Set<RadPage>;
    transition?: { startedAt: number; pools: RadPagePool[] };
  };
  constructor(scheduler: RadStreamScheduler);
  get selectionBaselineId(): number;
  queue(selection: ReadyCut["selection"], pages: Set<RadPage>): void;
  publishPrepared(now: number, shown: boolean): boolean;
  takeReady(): ReadyCut | undefined;
  start(ready: ReadyCut, now: number): boolean;
  snapshotPools(
    sources: RadChunkedCut[],
    pools: RadPagePool[],
    locate?: (
      page: RadPage,
    ) => RadPage["storage"] | { pool: RadPagePool; slot: number } | undefined,
  ): RadSelectionSnapshot[];
  commitPools(prepared: RadPreparedSelection[], pools: RadPagePool[]): void;
  invalidate(): void;
  stop(): void;
  pins(page: RadPage): boolean;
  updateFade(now: number): boolean;
  snapshotDisplayed(): Promise<RadChunkedCut[]>;
}
export {};
