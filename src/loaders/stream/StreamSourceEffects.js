import { SplatParameters } from "../../rendering/SplatParameters.js";
import { SplatEdit } from "../../scene/SplatEdit.js";
import { SplatEditBlind } from "../../scene/SplatEditBlind.js";

/** Mesh bindings shared by the batches of one streaming input. */
export class StreamSourceEffects {
  constructor({ meshModifiers = [], edits = [] }) {
    this.parameters = new SplatParameters();
    this.meshModifiers = [];
    this.edits = [];
    this.set("meshModifiers", meshModifiers);
    this.set("edits", edits);
  }

  set(key, values) {
    if (!Array.isArray(values)) throw new TypeError(`${key} must be an array`);
    const items = [...new Set(values)];
    const current = this[key];
    if (
      items.length === current.length &&
      items.every((item, i) => item === current[i])
    )
      return false;
    for (const item of items) {
      if (key === "meshModifiers") {
        if (item?.isSplatModifier !== true)
          throw new TypeError("Expected a SplatModifier");
      } else if (
        !(item instanceof SplatEdit || item instanceof SplatEditBlind)
      ) {
        throw new TypeError("Expected a SplatEdit or SplatEditBlind");
      }
    }
    this[key] = items;
    return true;
  }

  applyTo(mesh, key) {
    if (key !== "edits")
      mesh.setSourceModifiers(this.meshModifiers, this.parameters);
    if (key !== "meshModifiers")
      mesh.edits = this.edits.length ? [...this.edits] : null;
  }
}
