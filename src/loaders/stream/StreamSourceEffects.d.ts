import type { SplatModifier } from "../../rendering/SplatModifier.js";
import type { SplatParameters } from "../../rendering/SplatParameters.js";
import type { SplatEdit } from "../../scene/SplatEdit.js";
import type { SplatEditBlind } from "../../scene/SplatEditBlind.js";
import type { SplatMesh } from "../../scene/SplatMesh.js";

export type StreamSourceEffectSettings = {
  /** Ordered shader modifiers shared by this input's current and future meshes. */
  shaderModifiers: readonly SplatModifier[];
  /** SDF and Blind edit groups applied to this input. */
  edits: readonly (SplatEdit | SplatEditBlind)[];
};

export declare class StreamSourceEffects {
  constructor(options: Partial<StreamSourceEffectSettings>);
  readonly parameters: SplatParameters;
  readonly shaderModifiers: StreamSourceEffectSettings["shaderModifiers"];
  readonly edits: StreamSourceEffectSettings["edits"];
  set<K extends keyof StreamSourceEffectSettings>(
    key: K,
    values: StreamSourceEffectSettings[K],
  ): boolean;
  applyTo(mesh: SplatMesh, key?: keyof StreamSourceEffectSettings): void;
}
export {};
