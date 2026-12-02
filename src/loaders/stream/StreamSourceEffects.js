import { SplatEdit } from "../../scene/SplatEdit.js";
import { SplatEditBlind } from "../../scene/SplatEditBlind.js";

function updatedList(current, values) {
  if (values === undefined) return current;
  const unique = [...new Set(values)];
  return unique.length === current.length &&
    unique.every((item, i) => item === current[i])
    ? current
    : unique;
}

/** Mesh bindings shared by the batches of one streaming input. */
export class StreamSourceEffects {
  constructor(options) {
    this.meshModifiers = [];
    this.edits = [];
    this.set(options);
  }

  snapshot() {
    return {
      meshModifiers: [...this.meshModifiers],
      edits: [...this.edits],
    };
  }

  set({ meshModifiers, edits }) {
    const modifiers = updatedList(this.meshModifiers, meshModifiers);
    const groups = updatedList(this.edits, edits);
    const modifiersChanged = modifiers !== this.meshModifiers;
    const editsChanged = groups !== this.edits;
    if (!modifiersChanged && !editsChanged) return null;

    if (modifiersChanged) {
      for (const modifier of modifiers)
        if (modifier?.isSplatModifier !== true)
          throw new TypeError("Expected a SplatModifier");
    }
    if (editsChanged) {
      for (const edit of groups)
        if (!(edit instanceof SplatEdit || edit instanceof SplatEditBlind))
          throw new TypeError("Expected a SplatEdit or SplatEditBlind");
    }

    this.meshModifiers = modifiers;
    this.edits = groups;
    return { modifiersChanged, editsChanged };
  }

  applyTo(mesh, { modifiersChanged = true, editsChanged = true } = {}) {
    if (modifiersChanged) mesh.setSourceModifiers(this.meshModifiers);
    if (editsChanged) mesh.edits = this.edits.length ? [...this.edits] : null;
  }
}
