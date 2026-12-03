import type { SplatModifier } from "./SplatModifier.js";
import type { SplatModifierStack } from "./SplatModifierStack.js";

/** Validated execution order. A repeated modifier keeps its first position. */
export declare function modifierItems(
  modifiers: readonly SplatModifier[],
): SplatModifier[];
/** Identifies an ordered combination. */
export declare function modifierKey(items: readonly SplatModifier[]): string;

/** Shaders one renderer built for an ordered combination, one per variant. */
export interface SplatModifierProgram {
  readonly items: readonly SplatModifier[];
  readonly key: string;
  readonly cached: boolean;
  readonly disposed: boolean;
  resource<T extends { dispose(): void }>(name: string, create: () => T): T;
}

/**
 * The mesh programs cached by one renderer. A combination stays cached from its
 * first prepare or use until it is released, and is freed once unused.
 */
export declare class SplatModifierPrograms {
  private getProgram;
  private discardUnused;
  /** Explicit preparation waits for GPU compilation; ordinary draws build on demand. */
  prepare(
    modifiers: readonly SplatModifier[],
    compile: (program: SplatModifierProgram) => Promise<void>,
  ): Promise<SplatModifierProgram | undefined>;
  getCachedModifiers(): SplatModifier[][];
  /** Remove a combination from the cache. Users keep it until they switch away. */
  release(modifiers: readonly SplatModifier[]): void;
  /** Bind the stack once its backend resource has been built successfully. */
  acquire<T>(
    stack: SplatModifierStack,
    select: (program: SplatModifierProgram) => T,
  ): T;
  removeUser(program: SplatModifierProgram, user: SplatModifierStack): void;
  dispose(): void;
}
