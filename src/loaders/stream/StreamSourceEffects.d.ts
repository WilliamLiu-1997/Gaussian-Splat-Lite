import type { SplatModifier } from "../../rendering/SplatModifier.js";
import type { SplatEdit } from "../../scene/SplatEdit.js";
import type { SplatEditBlind } from "../../scene/SplatEditBlind.js";
import type { SplatMesh } from "../../scene/SplatMesh.js";

export type StreamSourceEffectSettings = {
  /** Ordered mesh modifiers shared by this input's current and future meshes. */
  meshModifiers: readonly SplatModifier[];
  /** SDF and Blind edit groups applied to this input. */
  edits: readonly (SplatEdit | SplatEditBlind)[];
};

type EffectChanges = {
  modifiersChanged: boolean;
  editsChanged: boolean;
};

export declare class StreamSourceEffects {
  constructor(options: Partial<StreamSourceEffectSettings>);
  private meshModifiers;
  private edits;
  snapshot(): StreamSourceEffectSettings;
  set(options: Partial<StreamSourceEffectSettings>): EffectChanges | null;
  applyTo(mesh: SplatMesh, changes?: EffectChanges): void;
}
export {};
