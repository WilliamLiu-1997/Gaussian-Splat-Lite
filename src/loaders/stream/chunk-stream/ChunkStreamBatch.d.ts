import type * as THREE from "three";
import type {
  SogRegionSplats,
  SogRegionSplatsOptions,
} from "../../../data/SogRegionSplats.js";
import type { ReorderedSplatResult } from "../../../data/defines.js";
import type { PendingUploads } from "../../../data/pendingUploads.js";
import { SplatMesh } from "../../../scene/SplatMesh.js";
import type { StreamSourceEffects } from "../StreamSourceEffects.js";

/** Regions share one source, one scene node and one accumulator generation call. */
export declare class ChunkStreamBatch extends SplatMesh {
  private group?;
  private onEmpty?;
  readonly source: SogRegionSplats;
  private readonly slots;
  constructor(
    options: SogRegionSplatsOptions & {
      group: THREE.Group;
      name: string;
      settings: { effects: StreamSourceEffects; transform: THREE.Matrix4 };
      uploads: PendingUploads;
      onEmpty: () => void;
    },
  );
  writeRegion(
    start: number,
    fileStart: number,
    data: ReorderedSplatResult,
  ): void;
  setRegionOpacity(start: number, opacity: number): void;
  releaseRegion(start: number): void;
  dispose(): void;
}
