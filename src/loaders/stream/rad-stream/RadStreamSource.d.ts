import type { Box3 } from "three";
import { StreamSource } from "../StreamSource.js";

export declare class RadStreamSource extends StreamSource {
  getBoundingBox(): Box3 | undefined;
}
