import { RadPageView } from "../../../data/RadPagedSplats.js";
import { SplatMesh } from "../../../scene/SplatMesh.js";
/** One input's pages in a pool, drawn with that input's transform. */
export class RadStreamBatch extends SplatMesh {
  constructor(storage, maxSh, palette, resolveView) {
    const source = new RadPageView(storage, palette, resolveView);
    super({ splats: source, maxSh });
    this.source = source;
    this.name = "rad-batch";
  }
  /** Redraw after the pool's fade coefficients change. */
  fadeChanged() {
    if (this.numSplats === 0) return false;
    this.updateVersion({ sort: false });
    return true;
  }
  commitSelection(cut) {
    const changed = this.source.commitSelection(cut);
    this.numSplats = this.source.getNumSplats();
    if (changed) this.updateMappingVersion();
    else this.updateVersion({ sort: false });
  }
  /** Drop outgoing records, or redraw when only the fade opacity changed. */
  finishFade(faded) {
    if (!this.source.finishFade()) return faded && this.fadeChanged();
    this.numSplats = this.source.getNumSplats();
    this.updateMappingVersion();
    return true;
  }
  dispose() {
    this.removeFromParent();
    super.dispose();
    // Old raycast hits can still query the retired source.
    this.splats = this.source;
  }
}
