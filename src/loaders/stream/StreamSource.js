import { checkForEachSplatArgs } from "../../data/splatData.js";
import {
  checkLodBehindPenalty,
  checkStreamTransform,
} from "./streamOptions.js";

export class StreamSource {
  #id;
  #scheduler;

  static register(scheduler, sources, input, options) {
    const { id, controller } = input;
    const initialized = Promise.resolve().then(() =>
      scheduler.initializeSource(input, options),
    );
    // biome-ignore lint/complexity/noThisInStatic: Construct the format-specific source handle.
    input.handle = new this(scheduler, id, initialized, controller.signal);
    sources.set(id, input);
    return id;
  }

  constructor(scheduler, id, initialized, signal) {
    this.#id = id;
    this.#scheduler = scheduler;
    signal.addEventListener(
      "abort",
      () => {
        this.#scheduler = undefined;
      },
      { once: true },
    );
    this.initialized = initialized;
    void initialized.catch(() => {});
  }

  get scheduler() {
    return this.#scheduler;
  }

  get id() {
    return this.#id;
  }

  requireSettings() {
    const settings = this.readSettings();
    if (!settings) throw new Error(`Streaming source ${this.id} was removed`);
    return settings;
  }

  getTransform() {
    return this.readSettings()?.transform.clone();
  }
  setTransform(value) {
    const transform = this.requireSettings().transform;
    if (transform.equals(checkStreamTransform(value))) return;
    transform.copy(value);
    for (const batch of this.batches()) {
      batch.matrix.copy(transform);
      batch.matrixWorldNeedsUpdate = true;
    }
    this.placementChanged();
  }

  getLodBehindPenalty() {
    return this.readSettings()?.lodBehindPenalty;
  }
  setLodBehindPenalty(value) {
    if (value !== undefined) checkLodBehindPenalty(value);
    const settings = this.requireSettings();
    if (settings.lodBehindPenalty === value) return;
    settings.lodBehindPenalty = value;
    this.lodChanged();
  }

  getShaderModifiers() {
    return this.readSettings()?.effects.shaderModifiers.slice();
  }
  setShaderModifiers(value) {
    this.updateEffects("shaderModifiers", value);
  }

  getEdits() {
    return this.readSettings()?.effects.edits.slice();
  }
  setEdits(value) {
    this.updateEffects("edits", value);
  }

  updateEffects(key, values) {
    const { effects } = this.requireSettings();
    if (!effects.set(key, values)) return;
    for (const batch of this.batches()) effects.applyTo(batch, key);
    this.scheduler.changed();
  }

  setParameter(name, value) {
    if (this.requireSettings().effects.parameters.set(name, value))
      this.scheduler.changed();
  }
  getParameter(name) {
    return this.readSettings()?.effects.parameters.get(name);
  }
  deleteParameter(name) {
    if (this.requireSettings().effects.parameters.delete(name))
      this.scheduler.changed();
  }

  forEachSplat(callback, { step = 1 } = {}) {
    checkForEachSplatArgs(callback, step);
    if (!this.scheduler) return;
    const visit = (index, center, scales, quaternion, opacity, color) =>
      callback(index, center, scales, quaternion, opacity, color, this.id);
    let start = 0;
    for (const batch of Array.from(this.batches())) {
      if (batch.numSplats)
        start = batch.source.forEachSplatFrom(visit, step, start);
    }
  }

  getNumSplats() {
    if (!this.scheduler) return;
    let count = 0;
    for (const batch of this.batches()) count += batch.numSplats;
    return count;
  }
}
