import type { SplatAccumulator } from "../SplatAccumulator.js";
import type { SplatModifierStack } from "../SplatModifierStack.js";
import type { SplatBackend, SplatMaterial } from "../backend.js";

export declare class DrawModifiers {
  private readonly backend;
  private meshes;
  private global;
  private mappingVersion;
  private hasSeeds;
  private modifierRevision;
  readonly pending: { sorted: SplatMaterial; stochastic: SplatMaterial } | null;
  constructor(backend: Exclude<SplatBackend, { kind: "webgpu" }>);
  update(display: SplatAccumulator, global: SplatModifierStack | null): void;
  apply(display: SplatAccumulator, current: SplatAccumulator): boolean;
  disposePending(): void;
}
