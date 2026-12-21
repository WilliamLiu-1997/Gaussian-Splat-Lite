import type { SplatModifier } from "./SplatModifier.js";
import type { SplatModifierStack } from "./SplatModifierStack.js";

/** Validated execution order. A repeated modifier keeps its first position. */
export declare function modifierItems(
  modifiers: readonly SplatModifier[],
): SplatModifier[];
/** Identifies an ordered modifier list. */
export declare function modifierKey(items: readonly SplatModifier[]): string;

/** Shaders one renderer built for an ordered modifier list, one per variant. */
export interface SplatModifierProgram {
  readonly items: readonly SplatModifier[];
  readonly key: string;
  readonly glslTag: string;
  readonly cached: boolean;
  readonly error: Error | null;
  fail(error: Error): void;
  readonly disposed: boolean;
  readonly compiling: Promise<void> | null;
  compileOnce(build: () => Promise<void>): Promise<void>;
  resource<T extends { dispose(): void }>(name: string, create: () => T): T;
}

/**
 * The modifier programs cached by one renderer. A list stays cached from its
 * first prepare or use until it is released, and is freed once unused.
 */
export declare class SplatModifierPrograms {
  readonly base: SplatModifierProgram;
  private readonly pending;
  private readonly captures;
  private readonly compile;
  constructor(compile: (program: SplatModifierProgram) => Promise<void>);
  attachCapture(capture: SplatModifierPrograms): Promise<void>;
  detachCapture(capture: SplatModifierPrograms): void;
  private getProgram;
  private discardUnused;
  /** Explicit preparation waits for GPU compilation; ordinary draws build on demand. */
  prepare(modifiers: readonly SplatModifier[]): Promise<void>;
  private prepareProgram;
  getCachedModifiers(): SplatModifier[][];
  /** Remove a list from the cache. Users keep it until they switch away. */
  release(modifiers: readonly SplatModifier[]): void;
  private releaseProgram;
  /** Bind the stack once its backend resource has been built successfully. */
  acquire<T>(
    stack: SplatModifierStack,
    select: (program: SplatModifierProgram) => T,
  ): T;
  removeUser(program: SplatModifierProgram, user: SplatModifierStack): void;
  dispose(): Promise<void>;
}
