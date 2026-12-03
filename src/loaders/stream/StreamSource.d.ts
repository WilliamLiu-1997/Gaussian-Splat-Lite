import type { Box3, Matrix4 } from "three";
import type { SplatModifier } from "../../rendering/SplatModifier.js";
import type { SplatParameterValue } from "../../rendering/SplatParameters.js";
import type { SplatEdit } from "../../scene/SplatEdit.js";
import type { SplatEditBlind } from "../../scene/SplatEditBlind.js";
import type { ChunkStreamScheduler } from "./chunk-stream/ChunkStreamScheduler.js";
import type { RadStreamScheduler } from "./rad-stream/RadStreamScheduler.js";
import type { StreamSplatCallback } from "./streamOptions.js";

export declare abstract class StreamSource {
  private static register;
  protected constructor(
    scheduler: RadStreamScheduler | ChunkStreamScheduler,
    id: number,
    initialized: Promise<number>,
    signal: AbortSignal,
  );
  get id(): number;
  get scheduler(): RadStreamScheduler | ChunkStreamScheduler | undefined;
  /** Resolves to this source ID when its metadata is ready. */
  readonly initialized: Promise<number>;
  /** Returns a copy of the model-to-group transform. */
  getTransform(): Matrix4 | undefined;
  setTransform(value: Matrix4): void;
  /** This input's override, or undefined while it follows the scheduler. */
  getLodBehindPenalty(): number | undefined;
  /** Pass undefined to follow the scheduler's value. Must be finite and at least 1. */
  setLodBehindPenalty(value: number | undefined): void;
  getShaderModifiers(): SplatModifier[] | undefined;
  setShaderModifiers(value: readonly SplatModifier[]): void;
  getEdits(): (SplatEdit | SplatEditBlind)[] | undefined;
  setEdits(value: readonly (SplatEdit | SplatEditBlind)[]): void;
  setParameter(name: string, value: SplatParameterValue): void;
  getParameter(name: string): SplatParameterValue | undefined;
  deleteParameter(name: string): void;
  /** Approximate group-local bounds of this input. */
  abstract getBoundingBox(): Box3 | undefined;
  forEachSplat(
    callback: StreamSplatCallback,
    options?: { step?: number },
  ): void;
  getNumSplats(): number | undefined;
}
