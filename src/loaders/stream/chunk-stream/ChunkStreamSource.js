import { Box3 } from "three";
import { StreamSource } from "../StreamSource.js";

export function checkEnvironment(value) {
  if (typeof value !== "boolean")
    throw new TypeError("environment must be a boolean");
  return value;
}

export function checkLodBaseDistance(value) {
  if (!Number.isFinite(value) || value <= 0)
    throw new Error("lodBaseDistance must be finite and positive");
  return value;
}

export function checkLodMultiplier(value) {
  if (!Number.isFinite(value) || value < 1)
    throw new Error("lodMultiplier must be finite and at least 1");
  return Math.max(1.2, value);
}

export class ChunkStreamSource extends StreamSource {
  readSettings() {
    return this.scheduler?.source(this.id).settings;
  }

  *batches() {
    for (const chunk of this.scheduler.source(this.id).activeChunks)
      if (chunk.batch) yield chunk.batch;
  }

  placementChanged() {
    this.scheduler.lastRequestedKey = "";
    void this.scheduler.requestSelection();
    this.scheduler.changed();
  }

  getEnvironment() {
    return this.readSettings()?.environment;
  }
  setEnvironment(value) {
    const settings = this.requireSettings();
    if (settings.environment === value) return;
    settings.environment = checkEnvironment(value);
    this.scheduler.sourceLodVersion++;
    this.scheduler.updateEnvironments();
    this.placementChanged();
  }

  getLodBaseDistance() {
    return this.readSettings()?.lodBaseDistance;
  }
  setLodBaseDistance(value) {
    if (value !== undefined) checkLodBaseDistance(value);
    this.setLod("lodBaseDistance", value);
  }

  getLodMultiplier() {
    return this.readSettings()?.lodMultiplier;
  }
  setLodMultiplier(value) {
    this.setLod(
      "lodMultiplier",
      value === undefined ? undefined : checkLodMultiplier(value),
    );
  }

  setLod(name, value) {
    const settings = this.requireSettings();
    if (settings[name] === value) return;
    settings[name] = value;
    this.lodChanged();
  }

  lodChanged() {
    this.scheduler.sourceLodVersion++;
    this.placementChanged();
  }

  getSceneExtra() {
    return this.scheduler?.source(this.id).metadata?.extra;
  }

  getBoundingBox() {
    const source = this.scheduler?.source(this.id);
    if (!source) return;
    const { metadata, settings } = source;
    const box = new Box3();
    if (metadata) {
      box.min.fromArray(metadata.bounds);
      box.max.fromArray(metadata.bounds, 3);
      box.applyMatrix4(settings.transform);
    }
    return box;
  }
}
