import { SplatModifier } from "gaussian-splat-lite";
import * as THREE from "three";
import { createTrails } from "./lightTrails.js";
import { revealOptions } from "./revealModifier.js";
import {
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

/** Attach after loading the splats and adding the target to the scene.
 * center is a world position, range is a radius in world units, speed is a playback multiplier.
 * layout places the light paths for the scene (see junkShopReveal.js).
 * Bounds are sampled at construction. Pass a SplatMesh for a mesh modifier, or
 * a GaussianSplatRenderer for visible meshes that accept renderer modifiers. Call
 * update(deltaSeconds) after initialized resolves, before rendering and dispose() when removing the effect.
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
  #lastTime = -1;
  #speed;
  #layered;

  constructor(
    target,
    {
      center,
      range,
      speed = 1,
      mode = "single",
      seed = Math.random() * 2 ** 32,
      layout,
      scene,
    } = {},
  ) {
    if (!layout) throw new TypeError("Expected a scene layout");
    const meshScope = typeof target.addMeshModifier === "function";
    if (!meshScope && typeof target.addRenderModifier !== "function")
      throw new TypeError("Expected a SplatMesh or GaussianSplatRenderer");
    if (!["single", "dual"].includes(mode))
      throw new RangeError("Expected single or dual reveal mode");
    if (!scene) {
      scene = target;
      while (scene.parent && !scene.isScene) scene = scene.parent;
    }
    if (!scene.isScene)
      throw new Error("Add the target to a scene or pass {scene}");
    const meshes = [];
    if (meshScope) meshes.push(target);
    else
      scene.traverseVisible((obj) => {
        if (
          obj.addMeshModifier &&
          obj.isInitialized &&
          obj.renderModifiersEnabled
        )
          meshes.push(obj);
      });

    const bounds = new THREE.Box3();
    const box = new THREE.Box3();
    for (const mesh of meshes) {
      mesh.updateWorldMatrix(true, false);
      bounds.union(
        mesh.getBoundingBox(true, box).applyMatrix4(mesh.matrixWorld),
      );
    }
    if (bounds.isEmpty() && (!center || range == null))
      throw new Error("Automatic bounds require loaded splats");
    center ??= bounds.getCenter(new THREE.Vector3());
    // Distance to the farthest box corner, including when center is off-center.
    const far = new THREE.Vector3().subVectors(bounds.max, center);
    far.max(new THREE.Vector3().subVectors(center, bounds.min));
    range = positive(range ?? (far.length() || 1), "range");
    this.speed = speed;
    this.#layered = mode === "dual";
    this.progress = 0;
    this.waveProgress = 0;
    const scale = range / referenceRadius;
    const options = revealOptions(
      center,
      1 / scale,
      this.#layered,
      layout.metric,
    );
    this.#pathToWorld
      .makeScale(scale, scale, scale)
      .setPosition(
        this.#point.copy(center).addScaledVector(meetingPoint, -scale),
      );
    // The path and the wave share a fixed world frame, even under a moving mesh.
    this.#group.matrixAutoUpdate = false;
    this.#group.matrixWorldAutoUpdate = false;
    this.#group.matrixWorld.copy(this.#pathToWorld);
    this.#trails = createTrails(
      this.#group,
      seed,
      meshes,
      this.#pathToWorld,
      this.#layered,
      layout,
    );
    if (meshScope) this.#trails.mesh.layers = target.layers;
    (meshScope ? target : scene).add(this.#group);
    this.initialized = this.#trails.mesh.initialized
      .then(() => {
        if (this.#disposed) return;
        const modifier = new SplatModifier(options);
        this.#removeModifier = () =>
          meshScope
            ? target.removeMeshModifier(modifier)
            : target.removeRenderModifier(modifier);
        this.#modifier = modifier;
        if (meshScope) target.addMeshModifier(modifier);
        else target.addRenderModifier(modifier);
      })
      .catch((error) => {
        this.dispose();
        throw error;
      });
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

  restart(seed = Math.random() * 2 ** 32) {
    this.#lastTime = -1;
    this.progress = 0;
    const ready = this.#trails.setSeed(seed);
    this.initialized = Promise.all([this.initialized, ready]).then(() => {});
    return this.initialized;
  }

  /** deltaSeconds is real elapsed time. Set progress (0..1) and pass 0 to scrub. */
  update(deltaSeconds) {
    if (!this.isInitialized) return;
    this.progress = THREE.MathUtils.clamp(
      this.progress + deltaSeconds / this.duration,
      0,
      1,
    );
    const time = this.progress * effectSeconds;
    if (time === this.#lastTime) return;
    const power = this.#trails.update(time);
    this.#lastTime = time;
    this.waveProgress = this.#trails.revealProgress(time);
    this.#modifier.setUniform("waveProgress", this.waveProgress);
    this.#modifier.setUniform("lightPower", power);
    if (this.#layered)
      this.#modifier.setUniform(
        "particleMotion",
        particleMotionAt(time, this.#motion),
      );
    this.#trails.lights.forEach((position, i) =>
      this.#modifier.setUniform(
        lightNames[i],
        this.#point.copy(position).applyMatrix4(this.#pathToWorld),
      ),
    );
  }

  dispose() {
    if (this.#disposed) return;
    this.#disposed = true;
    try {
      this.#removeModifier?.();
    } finally {
      this.#removeModifier = null;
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
