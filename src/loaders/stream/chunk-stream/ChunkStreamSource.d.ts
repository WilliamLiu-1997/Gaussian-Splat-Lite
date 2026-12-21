import type { Box3 } from "three";
import { StreamSource } from "../StreamSource.js";

export declare function checkEnvironment(value: boolean): boolean;
export declare function checkLodBaseDistance(value: number): number;
export declare function checkLodMultiplier(value: number): number;
export declare class ChunkStreamSource extends StreamSource {
  getEnvironment(): boolean | undefined;
  setEnvironment(value: boolean): void;
  getLodBaseDistance(): number | undefined;
  setLodBaseDistance(value: number | undefined): void;
  getLodMultiplier(): number | undefined;
  setLodMultiplier(value: number | undefined): void;
  getSceneExtra(): unknown;
  getBoundingBox(): Box3 | undefined;
}
