import * as THREE from "three";
import { createTrails } from "./lightTrails.js";
import { getRevealModifier } from "./revealModifier.js";
import {
  defaultLayout,
  effectSeconds,
  meetingPoint,
  referenceRadius,
  revealDuration,
} from "./revealSettings.js";

const lightNames = ["lightA", "lightB", "lightC"];

function positive(value, name) {
  if (!Number.isFinite(value) || value <= 0)
    throw new RangeError(`${name} must be positive and finite`);
  return value;
}

/** Bind modifiers and parameters to the target and add trails to its scene. */
export class SplatReveal {
  #names;
  #disposed = false;
  #pathToWorld = new THREE.Matrix4();
  #trails;
  #lastTime = -1;
  #speed;
  #layered;

  constructor({
    bounds,
    speed = 1,
    mode = "single",
    seed = Math.random() * 2 ** 32,
    layout = defaultLayout,
    slot = 0,
  } = {}) {
    if (!bounds?.isBox3 || bounds.isEmpty())
      throw new TypeError("Expected nonempty world-space bounds");
    if (!["single", "dual"].includes(mode))
      throw new RangeError("Expected single or dual reveal mode");
    const center = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    const radius = size.length() / 2;
    const scale =
      positive(radius === 0 ? 1 : radius, "bounds radius") / referenceRadius;
    this.speed = speed;
    this.#layered = mode === "dual";
    this.progress = 0;
    this.waveProgress = 0;

    this.#pathToWorld
      .makeScale(scale, scale, scale)
      .setPosition(center.clone().addScaledVector(meetingPoint, -scale));
    const pathBounds = new THREE.Box3().setFromCenterAndSize(
      meetingPoint,
      size.multiplyScalar(1 / scale),
    );
    this.#trails = createTrails(
      seed,
      pathBounds,
      this.#pathToWorld,
      this.#layered,
      layout,
    );
    this.trails = this.#trails.mesh;
    this.initialized = this.trails.initialized.then(() => {});

    const { modifier, parameters } = getRevealModifier(this.#layered, slot);
    this.#names = parameters;
    this.modifiers = [modifier];
    this.parameters = {
      [parameters.revealCenter]: center,
      [parameters.inverseScale]: 1 / scale,
      [parameters.metric]: layout.metric.clone(),
      [parameters.waveProgress]: 0,
      [parameters.lightPower]: 0,
      [parameters.lightA]: center.clone(),
      [parameters.lightB]: center.clone(),
      [parameters.lightC]: center.clone(),
    };
    if (this.#layered)
      this.parameters[parameters.particleMotion] = new THREE.Vector2();
  }

  get isInitialized() {
    return !this.#disposed && this.trails.isInitialized;
  }

  get speed() {
    return this.#speed;
  }
  set speed(value) {
    this.#speed = positive(value, "speed");
  }
  get duration() {
    return revealDuration / this.speed;
  }
  /** Playback time when the wave has covered a known world-space box. */
  getDurationForBounds(bounds) {
    return (
      (this.#trails.endTimeForBounds(bounds) / effectSeconds) * this.duration
    );
  }

  restart(seed = Math.random() * 2 ** 32) {
    this.#lastTime = -1;
    this.progress = 0;
    const ready = this.#trails.setSeed(seed);
    this.initialized = Promise.all([this.initialized, ready]).then(() => {});
    return this.initialized;
  }

  /** Set progress and pass 0 to scrub. Above 1 the wave continues beyond the box. */
  update(deltaSeconds) {
    if (!this.isInitialized) return false;
    this.trails.visible = true;
    this.progress = Math.max(this.progress + deltaSeconds / this.duration, 0);
    const time = this.progress * effectSeconds;
    if (time === this.#lastTime) return false;
    const flightTime = Math.min(time, effectSeconds);
    if (flightTime !== Math.min(this.#lastTime, effectSeconds)) {
      this.parameters[this.#names.lightPower] = this.#trails.update(flightTime);
      this.#trails.lights.forEach((position, i) => {
        const name = lightNames[i];
        const light = this.parameters[this.#names[name]];
        light.copy(position).applyMatrix4(this.#pathToWorld);
        this.trails.setParameter(name, light);
      });
    }
    this.#lastTime = time;
    this.waveProgress = this.#trails.revealProgress(time);
    this.parameters[this.#names.waveProgress] = this.waveProgress;
    if (this.#layered)
      particleMotionAt(time, this.parameters[this.#names.particleMotion]);
    return true;
  }

  dispose() {
    if (this.#disposed) return;
    this.#disposed = true;
    this.trails.removeFromParent();
    this.#trails.dispose();
  }
}

function particleMotionAt(time, target) {
  const seconds = (time * revealDuration) / effectSeconds;
  const envelope = THREE.MathUtils.smoothstep(seconds, 1, 1.35);
  return target.set(0.5 * envelope, 2.3 * seconds);
}
