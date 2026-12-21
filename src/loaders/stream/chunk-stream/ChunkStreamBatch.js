import { SogRegionSplats } from "../../../data/SogRegionSplats.js";
import { SplatMesh } from "../../../scene/SplatMesh.js";
/** Regions share one source, one scene node and one accumulator generation call. */
export class ChunkStreamBatch extends SplatMesh {
  constructor({ group, onEmpty, name, settings, uploads, ...options }) {
    const source = new SogRegionSplats(options);
    super({ splats: source, maxSh: options.numSh });
    this.group = group;
    this.onEmpty = onEmpty;
    this.slots = new Map();
    this.source = source;
    this.matrixAutoUpdate = false;
    settings.effects.applyTo(this);
    this.matrix.copy(settings.transform);
    this.matrixWorldNeedsUpdate = true;
    source.uploadQueue = uploads;
    this.name = name;
  }
  writeRegion(start, fileStart, data) {
    const count = data.numSplats;
    // The scheduler assigns disjoint fixed slots; only occupancy changes.
    this.source.write(start, fileStart, data);
    this.slots.set(start, count);
  }
  setRegionOpacity(start, opacity) {
    const count = this.slots.get(start);
    if (count === undefined) return;
    const changed = this.source.setOpacity(start, count, opacity);
    if (!changed) return;
    if (changed.visibilityChanged) {
      this.numSplats = this.source.getNumSplats();
      this.updateMappingVersion();
      if (this.numSplats > 0 && this.parent !== this.group) {
        this.layers.mask = this.group.layers.mask;
        this.group.add(this);
      } else if (this.numSplats === 0) this.removeFromParent();
    } else this.updateFadeVersion();
  }
  releaseRegion(start) {
    if (!this.slots.has(start)) return;
    this.setRegionOpacity(start, 0);
    this.source.release(start);
    this.slots.delete(start);
    if (!this.slots.size) {
      const onEmpty = this.onEmpty;
      this.dispose();
      onEmpty();
    }
  }
  dispose() {
    this.removeFromParent();
    this.group = undefined;
    this.onEmpty = undefined;
    this.slots.clear();
    super.dispose();
    // Old raycast hits can still query the retired source.
    this.splats = this.source;
  }
}
