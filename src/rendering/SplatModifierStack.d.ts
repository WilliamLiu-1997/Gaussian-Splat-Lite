import type { SplatFragmentModifier, SplatModifier } from "./SplatModifier.js";
import type {
  SplatModifierProgram,
  SplatModifierPrograms,
} from "./SplatModifierPrograms.js";
import type { SplatParameters } from "./SplatParameters.js";

/** One owner's ordered modifiers and parameters. Renderers hold the programs. */
export declare class SplatModifierStack {
  constructor(
    items: readonly (SplatModifier | SplatFragmentModifier)[],
    parameters: SplatParameters,
    onChange: () => void,
  );
  readonly items: readonly (SplatModifier | SplatFragmentModifier)[];
  readonly key: string;
  readonly parameters: SplatParameters;
  readonly parameterNames: ReadonlySet<string>;
  readonly version: number;
  /** Programs in use, by renderer. */
  readonly programs: Map<SplatModifierPrograms, SplatModifierProgram>;
  invalidate(): void;
  static replace(
    stack: SplatModifierStack | null,
    modifiers: readonly SplatModifier[],
    parameters: SplatParameters,
    onChange: () => void,
  ): SplatModifierStack | null;
  dispose(): void;
}
