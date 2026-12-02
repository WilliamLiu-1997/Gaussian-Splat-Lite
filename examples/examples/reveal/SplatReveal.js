import { SplatModifier } from "gaussian-splat-lite";
import * as THREE from "three";
import { createTrails } from "./lightTrails.js";
import { revealOptions } from "./revealModifier.js";
import {
  defaultLayout,
  effectSeconds,
  meetingPoint,
  referenceRadius,
  revealDuration,
} from "./revealSettings.js";
import { streamReveal } from "./streamReveal.js";

const lightNames = ["lightA", "lightB", "lightC"];

function positive(value, name) {
  if (!Number.isFinite(value) || value <= 0)
    throw new RangeError(`${name} must be positive and finite`);
  return value;
}

/** Pass world-space bounds for the reveal. Use sourceId to target one streaming input.
 * Call update(deltaSeconds) before rendering and dispose() when removing the effect.
 */
export class SplatReveal {
  #modifier;
  #removeModifier;
  #disposed = false;
  #group = new THREE.Group();
  #pathToWorld = new THREE.Matrix4();
  #point = new THREE.Vector3();
  #motion = new THREE.Vector2();
  #trails;
  #hasStreamSplats;
  #lastTime = -1;
  #speed;
  #layered;

  constructor(
    target,
    {
      bounds,
      speed = 1,
      mode = "single",
      seed = Math.random() * 2 ** 32,
      layout = defaultLayout,
      scene,
      sourceId,
    } = {},
  ) {
    if (!bounds?.isBox3 || bounds.isEmpty())
      throw new TypeError("Expected nonempty world-space bounds");
    const meshScope = typeof target.addMeshModifier === "function";
    const streaming = typeof target.setSourceSettings === "function";
    if (
      !streaming &&
      !meshScope &&
      typeof target.addRenderModifier !== "function"
    )
      throw new TypeError(
        "Expected a SplatMesh, renderer or streaming scheduler",
      );
    if (sourceId !== undefined && !streaming)
      throw new TypeError("sourceId requires a streaming scheduler");
    if (!["single", "dual"].includes(mode))
      throw new RangeError("Expected single or dual reveal mode");
    const root = streaming ? target.group : target;
    if (!scene) {
      scene = root;
      while (scene.parent && !scene.isScene) scene = scene.parent;
    }
    if (!scene.isScene)
      throw new Error("Add the target to a scene or pass {scene}");
    const center = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    const radius = size.length() / 2;
    const scale =
      positive(radius === 0 ? 1 : radius, "bounds radius") / referenceRadius;
    this.speed = speed;
    this.#layered = mode === "dual";
    this.progress = 0;
    this.waveProgress = 0;
    this.#group.matrixAutoUpdate = false;
    this.#group.matrixWorldAutoUpdate = false;

    this.#pathToWorld
      .makeScale(scale, scale, scale)
      .setPosition(
        this.#point.copy(center).addScaledVector(meetingPoint, -scale),
      );
    this.#group.matrixWorld.copy(this.#pathToWorld);
    const pathBounds = new THREE.Box3().setFromCenterAndSize(
      meetingPoint,
      size.multiplyScalar(1 / scale),
    );
    const modifier = new SplatModifier(
      revealOptions(center, 1 / scale, this.#layered, layout.metric),
    );
    this.#trails = createTrails(
      this.#group,
      seed,
      pathBounds,
      this.#pathToWorld,
      this.#layered,
      layout,
    );
    if (meshScope || streaming) {
      this.#group.visible = !streaming;
      this.#trails.mesh.layers = root.layers;
      root.add(this.#group);
    } else {
      scene.add(this.#group);
    }

    if (streaming) {
      this.#hasStreamSplats = () => target.getNumSplats(sourceId) > 0;
      const stream = streamReveal(target, sourceId, modifier, () =>
        this.dispose(),
      );
      this.#removeModifier = stream.detach;
      try {
        stream.attach();
      } catch (error) {
        this.dispose();
        throw error;
      }
    }
    this.initialized = this.#trails.mesh.initialized
      .then(() => {
        if (this.#disposed) return;
        if (meshScope) {
          this.#removeModifier = () => target.removeMeshModifier(modifier);
          target.addMeshModifier(modifier);
        } else if (!streaming) {
          this.#removeModifier = () => target.removeRenderModifier(modifier);
          target.addRenderModifier(modifier);
        }
        this.#modifier = modifier;
      })
      .catch((error) => {
        this.dispose();
        throw error;
      });
    void this.initialized.catch(() => {});
  }

  get isInitialized() {
    return !!this.#modifier && this.#trails.mesh.isInitialized;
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
    if (!this.isInitialized) return;
    const delta = this.#hasStreamSplats ? 0 : deltaSeconds;
    if (this.#hasStreamSplats) {
      if (!this.#hasStreamSplats()) return;
      this.#hasStreamSplats = undefined;
      this.#group.visible = true;
    }
    this.progress = Math.max(this.progress + delta / this.duration, 0);
    const time = this.progress * effectSeconds;
    if (time === this.#lastTime) return;
    const flightTime = Math.min(time, effectSeconds);
    if (flightTime !== Math.min(this.#lastTime, effectSeconds)) {
      const power = this.#trails.update(flightTime);
      this.#modifier.setUniform("lightPower", power);
      this.#trails.lights.forEach((position, i) =>
        this.#modifier.setUniform(
          lightNames[i],
          this.#point.copy(position).applyMatrix4(this.#pathToWorld),
        ),
      );
    }
    this.#lastTime = time;
    this.waveProgress = this.#trails.revealProgress(time);
    this.#modifier.setUniform("waveProgress", this.waveProgress);
    if (this.#layered)
      this.#modifier.setUniform(
        "particleMotion",
        particleMotionAt(time, this.#motion),
      );
  }

  dispose() {
    if (this.#disposed) return;
    this.#disposed = true;
    try {
      this.#removeModifier?.();
    } finally {
      this.#removeModifier = null;
      this.#hasStreamSplats = undefined;
      this.#modifier = null;
      this.#group.removeFromParent();
      this.#trails.dispose();
    }
  }
}

function particleMotionAt(time, target) {
  const seconds = (time * revealDuration) / effectSeconds;
  const envelope = THREE.MathUtils.smoothstep(seconds, 1, 1.35);
  return target.set(0.5 * envelope, 2.3 * seconds);
}
