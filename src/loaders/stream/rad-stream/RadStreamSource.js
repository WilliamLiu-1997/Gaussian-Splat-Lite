import { StreamSource } from "../StreamSource.js";

export class RadStreamSource extends StreamSource {
  readSettings() {
    return this.scheduler?.input(this.id);
  }

  batches() {
    return this.scheduler.pools.viewsOf(this.readSettings());
  }

  lodChanged() {
    this.scheduler.sourceRevision++;
    this.scheduler.invalidatePendingSelection();
    this.placementChanged();
  }

  placementChanged() {
    this.scheduler.revision++;
    this.scheduler.changed();
  }

  getBoundingBox() {
    const input = this.readSettings();
    if (!input) return;
    const box = input.bounds.clone().applyMatrix4(input.transform);
    // Selected Gaussians can extend beyond the coarse root bounds.
    for (const batch of this.scheduler.pools.viewsOf(input))
      if (batch.numSplats)
        box.union(batch.getBoundingBox(false).applyMatrix4(batch.matrix));
    return box;
  }
}
