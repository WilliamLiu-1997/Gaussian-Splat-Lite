import type { SplatModifier } from "./SplatModifier.js";

export declare class SplatModifierStack {
  constructor(items: readonly SplatModifier[], onChange: () => void);
  readonly items: readonly SplatModifier[];
  readonly useSeed: boolean;
  readonly version: number;
  static add(
    stack: SplatModifierStack | null,
    modifier: SplatModifier,
    onChange: () => void,
  ): SplatModifierStack;
  static remove(
    stack: SplatModifierStack | null,
    modifier: SplatModifier,
    onChange: () => void,
  ): SplatModifierStack | null;
  resource<T extends { dispose(): void }>(key: string, create: () => T): T;
  dispose(): void;
}
