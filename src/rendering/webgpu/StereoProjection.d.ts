import type { Camera } from "three";
import type { SplatAccumulator } from "../SplatAccumulator.js";
import type { SplatModifierProgram } from "../SplatModifierPrograms.js";

export declare class StereoProjection {
  constructor(
    compile: (program: SplatModifierProgram | null) => Promise<void>,
    onChange: () => void,
  );
  readonly started: boolean;
  private state;
  start(programs: Iterable<SplatModifierProgram>): void;
  prepare(program: SplatModifierProgram): Promise<void>;
  ready(program: SplatModifierProgram | null): boolean;
  modifiersReady(accumulator: SplatAccumulator, cameras: Camera[]): boolean;
}
