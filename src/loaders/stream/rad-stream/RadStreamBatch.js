import { RadPageView } from "../../../data/RadPagedSplats.js";
import { SplatMesh } from "../../../scene/SplatMesh.js";
/** One input's pages in a pool, drawn with that input's transform. */
export class RadStreamBatch extends SplatMesh {
  constructor(storage, maxSh, palette, resolveView) {
    const source = new RadPageView(storage, palette, resolveView);
    super({ splats: source, maxSh });
    this.source = source;
    this.fading = false;
    this.name = "rad-batch";
  }
  /** Redraw after the pool's fade coefficients change. */
  fadeChanged() {
    if (!this.fading) return false;
    this.updateFadeVersion();
    return true;
  }
  commitSelection(cut) {
    const changed = this.source.commitSelection(cut);
    this.numSplats = this.source.getNumSplats();
    this.fading = cut.fading;
    if (changed) this.updateMappingVersion();
    else this.fadeChanged();
  }
  /** Drop outgoing records, or redraw when only the fade opacity changed. */
  finishFade(faded) {
    const opacityChanged = this.fading && faded;
    this.fading = false;
    if (this.source.finishFade()) {
      this.numSplats = this.source.getNumSplats();
      this.updateMappingVersion();
      return true;
    }
    if (opacityChanged) this.updateFadeVersion();
    return opacityChanged;
  }
  dispose() {
    this.removeFromParent();
    super.dispose();
    // Old raycast hits can still query the retired source.
    this.splats = this.source;
  }
}
