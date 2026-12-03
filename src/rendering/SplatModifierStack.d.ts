import type { SplatModifier } from "./SplatModifier.js";

import type { SplatParameters } from "./SplatParameters.js";

export declare class SplatModifierStack {
  constructor(
    items: readonly SplatModifier[],
    parameters: SplatParameters,
    onChange: () => void,
  );
  readonly parameters: SplatParameters;
  readonly parameterNames: ReadonlySet<string>;
  invalidate(): void;
  readonly items: readonly SplatModifier[];
  readonly useSeed: boolean;
  readonly version: number;
  static replace(
    stack: SplatModifierStack | null,
    modifiers: readonly SplatModifier[],
    parameters: SplatParameters,
    onChange: () => void,
  ): SplatModifierStack | null;
  resource<T extends { dispose(): void }>(key: string, create: () => T): T;
  dispose(): void;
}
