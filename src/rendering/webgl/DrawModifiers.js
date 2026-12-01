import { Vector3 } from "three";
import { IndexedSplats } from "../../data/IndexedSplats.js";
import { SplatMesh } from "../../scene/SplatMesh.js";

/** Ranges refer to the displayed accumulator, even while another mapping sorts. */
export class DrawModifiers {
  constructor(backend) {
    this.backend = backend;
    this.meshes = new Map();
    this.global = null;
    this.pending = null;
  }

  update(display, global) {
    const hasSeeds = !!display.target?.textures[2];
    const mappingVersion = display.numSplats ? display.mappingVersion : -1;
    if (
      this.modifierRevision === SplatMesh.modifierRevision &&
      this.mappingVersion === mappingVersion &&
      this.global === global &&
      this.hasSeeds === hasSeeds
    )
      return;

    const meshes = new Map();
    let changed = this.global !== global;
    for (const { node, source, base, count } of display.mapping) {
      const stack = node.meshModifierStack;
      if (!stack) continue;
      const indexed = source instanceof IndexedSplats;
      if (indexed && !hasSeeds) continue;
      let entry = this.meshes.get(node);
      if (entry?.stack !== stack || entry.indexed !== indexed) {
        entry = { stack, indexed, range: { value: new Vector3() } };
        changed = true;
      }
      entry.range.value.set(base, base + count, node.stochasticSeedBase);
      meshes.set(node, entry);
    }
    if (changed || meshes.size !== this.meshes.size) {
      const groups = [...meshes.values()];
      const useSeed =
        !!global?.useSeed || groups.some((group) => group.indexed);
      if (global) groups.push({ stack: global });
      const binding = groups.length ? { groups, useSeed } : null;
      const sorted = this.backend.createMaterial(false, binding);
      const stochastic = this.backend.createMaterial(true, binding);
      this.disposePending();
      this.pending = { sorted, stochastic };
      // Three can still draw the old material from the current render list.
      for (const [node, entry] of this.meshes)
        if (meshes.get(node) !== entry) entry.range.value.setScalar(0);
    }
    this.meshes = meshes;
    this.global = global;
    this.mappingVersion = mappingVersion;
    this.hasSeeds = hasSeeds;
    this.modifierRevision = SplatMesh.modifierRevision;
  }

  apply(display, current) {
    if (!this.pending) return false;
    // Both accumulators can be displayed before the next scene update.
    if (
      this.global?.useSeed &&
      [display, current].some(
        (accumulator) =>
          accumulator.numSplats && !accumulator.target?.textures[2],
      )
    )
      return false;
    const { sortedMaterial, stochasticMaterial } = this.backend;
    this.backend.sortedMaterial = this.pending.sorted;
    this.backend.stochasticMaterial = this.pending.stochastic;
    this.pending = null;
    queueMicrotask(() => {
      sortedMaterial.dispose();
      stochasticMaterial.dispose();
    });
    return true;
  }

  disposePending() {
    this.pending?.sorted.dispose();
    this.pending?.stochastic.dispose();
    this.pending = null;
  }
}
