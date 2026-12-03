import {
  get_raycast_buffer,
  get_raycast_buffer2,
  get_raycast_indices,
  raycast_splat_buffers,
} from "gaussian-splat-rs";
import * as THREE from "three";
import { Splats } from "../data/Splats.js";
import { SplatRaycastQuery } from "../data/raycast.js";
import { checkForEachSplatArgs } from "../data/splatData.js";
import { SplatModifierStack } from "../rendering/SplatModifierStack.js";
import { SplatParameters } from "../rendering/SplatParameters.js";
import { abortable } from "../runtime/abort.js";
import * as wasm from "../runtime/wasm.js";
import { SplatEdit, SplatEditSdf, SplatEdits } from "./SplatEdit.js";
import { SplatEditBlind } from "./SplatEditBlind.js";
import { SplatEditBlindField } from "./SplatEditBlindField.js";
let raycastVisibleIndices = new Uint32Array(0);
const raycastWorldToMesh = new THREE.Matrix4();
const raycastDirectionMatrix = new THREE.Matrix3();
const raycastOrigin = new THREE.Vector3();
const raycastDirection = new THREE.Vector3();
const NO_EDIT_GROUPS = Object.freeze([]);
function validateSplatMeshInitializationInputs(options) {
  const inputs = [];
  if (options.url !== undefined) inputs.push("url");
  if (options.file !== undefined) inputs.push("file");
  if (options.fileBytes !== undefined) inputs.push("fileBytes");
  if (options.splats !== undefined) inputs.push("splats");
  if (inputs.length > 1) {
    throw new Error(
      `SplatMesh initialization inputs are mutually exclusive; provide only one of url, file, fileBytes, or splats (received: ${inputs.join(", ")})`,
    );
  }
}
function sourceDetachedError() {
  return new DOMException("SplatMesh source was detached", "AbortError");
}
/** A scene object backed by a fixed encoded splat source and RGBA SDF edits. */
export class SplatMesh extends THREE.Object3D {
  /** SH limit fixed at construction; loading a file also caps its stored SH data. */
  get maxSh() {
    return this._maxSh;
  }
  get isInitialized() {
    return this.splats?.isInitialized ?? false;
  }
  get initialized() {
    const source = this.splats;
    // Read every frame: the callbacks live in their own method, so this
    // getter allocates nothing while the source is unchanged.
    if ((source?.initialized ?? null) !== this.lastInitialization)
      this.followInitialization(source);
    return this.readiness;
  }
  followInitialization(source) {
    if (!source) {
      this.lastInitialization = null;
      this.readiness = Promise.reject(sourceDetachedError());
      void this.readiness.catch(() => {});
      return;
    }
    const pending = source.initialized;
    this.lastInitialization = pending;
    const ready = pending.then(
      async () => {
        if (pending === this.splats?.initialized) {
          this.numSplats = source.getNumSplats();
          this.updateMappingVersion();
          await this.onLoad?.(this);
        }
        if (!this.splats) throw sourceDetachedError();
        return pending === this.splats.initialized ? this : this.initialized;
      },
      (error) => {
        if (this.splats && pending !== this.splats.initialized)
          return this.initialized;
        throw error;
      },
    );
    this.readiness = abortable(ready, this.initializationController.signal);
    void this.readiness.catch(() => {});
  }
  constructor(options = {}) {
    super();
    this.initializationController = new AbortController();
    this.numSplats = 0;
    this.recolor = new THREE.Color(1, 1, 1);
    this.opacity = 1;
    this._maxSh = options.maxSh ?? 4;
    if (!Number.isInteger(this._maxSh) || this._maxSh < 0 || this._maxSh > 4)
      throw new Error("maxSh must be an integer between 0 and 4");
    this.edits = null;
    this.sdfEdits = null;
    this.modifierParameters = new SplatParameters();
    this.meshModifierStack = null;
    this._renderModifiersEnabled = options.renderModifiersEnabled ?? true;
    this.stochasticSeedBase = Math.imul(this.id + 1, 0x9e3779b9) >>> 0;
    this.version = 0;
    this.sortVersion = 0;
    this.fadeVersion = 0;
    this.centerVersion = 0;
    this.mappingVersion = 0;
    this.lastNumSplats = -1;
    this.lastMatrixWorld = new THREE.Matrix4();
    this.hasLastMatrixWorld = false;
    this.lastRecolor = new THREE.Vector4().setScalar(Number.NaN);
    this.sdfCoordinateOrigin = new THREE.Vector3();
    if (options.splats !== undefined && !(options.splats instanceof Splats)) {
      throw new TypeError("SplatMesh splats must be a Splats instance");
    }
    validateSplatMeshInitializationInputs(options);
    this.splats =
      options.splats ??
      new Splats({
        url: options.url,
        file: options.file,
        fileBytes: options.fileBytes,
        fileType: options.fileType,
        fileName: options.fileName,
        maxSh: this.maxSh,
        blindData: options.blindData,
        resolveFile: options.resolveFile,
        postDecode: options.postDecode,
        onProgress: options.onProgress,
      });
    this.numSplats = this.splats.getNumSplats();
    this.editable = options.editable ?? true;
    this.raycastable = options.raycastable ?? true;
    this.minRaycastOpacity = options.minRaycastOpacity ?? 0.1;
    this.onFrame = options.onFrame;
    this.onLoad = options.onLoad;
    void this.initialized;
  }
  forEachSplat(callback, { step = 1 } = {}) {
    // Checked here too: a mesh without a source visits nothing.
    checkForEachSplatArgs(callback, step);
    this.splats?.forEachSplat(callback, { step });
  }
  get renderModifiersEnabled() {
    return this._renderModifiersEnabled;
  }
  set renderModifiersEnabled(enabled) {
    if (this._renderModifiersEnabled === enabled) return;
    this._renderModifiersEnabled = enabled;
    this.meshModifierChanged();
  }
  setParameter(name, value) {
    this.modifierParameters.set(name, value);
  }
  getParameter(name) {
    return this.modifierParameters.get(name);
  }
  deleteParameter(name) {
    this.modifierParameters.delete(name);
  }
  get meshModifiers() {
    return [...(this.meshModifierStack?.items ?? [])];
  }
  setMeshModifiers(modifiers) {
    this.setMeshModifierStack(
      SplatModifierStack.replace(
        this.meshModifierStack,
        modifiers,
        this.modifierParameters,
        () => this.meshModifierChanged(),
      ),
    );
  }
  setSourceModifiers(modifiers, parameters) {
    this.modifierParameters.inherit(parameters);
    this.setMeshModifierStack(
      modifiers.length
        ? new SplatModifierStack(modifiers, this.modifierParameters, () =>
            this.meshModifierChanged(),
          )
        : null,
    );
  }
  setMeshModifierStack(next) {
    if (next === this.meshModifierStack) return;
    this.meshModifierStack?.dispose();
    this.meshModifierStack = next;
    this.meshModifierChanged();
  }
  meshModifierChanged() {
    this.updateVersion({ sort: false });
    this.traverseAncestors((parent) => {
      if (parent.isScene)
        parent.dispatchEvent({ type: "splatModifierChanged" });
    });
  }
  dispose() {
    this.initializationController.abort(sourceDetachedError());
    this.setMeshModifierStack(null);
    this.edits = null;
    super.dispose();
    this.sdfEdits?.dispose();
    this.sdfEdits = null;
    this.splats?.dispose();
    this.splats = undefined;
    this.numSplats = 0;
    this.updateMappingVersion();
  }
  /** Copy cached local bounds; false includes scale/rotation and shape at source alpha 0.01. */
  getBoundingBox(centersOnly = true, target = new THREE.Box3()) {
    if (!this.isInitialized) {
      throw new Error(
        "Cannot get bounding box before SplatMesh is initialized",
      );
    }
    return this.splats.getBoundingBox(centersOnly, target);
  }
  frameUpdate(
    { time, deltaTime, globalEdits, shrinkResources = false },
    callbacks = true,
  ) {
    if (callbacks) this.onFrame?.({ mesh: this, time, deltaTime });
    const source = this.splats;
    if (!source) {
      return;
    }
    // Follow source reinitialization even when callers only keep rendering.
    void this.initialized;
    let updated = false;
    let centersUpdated = false;
    let transformUpdated = false;
    const count = source.getNumSplats();
    if (source !== this.lastSplats) {
      this.lastSplats = source;
      updated = true;
      centersUpdated = true;
    }
    if (count !== this.lastNumSplats) {
      this.lastNumSplats = count;
      this.numSplats = count;
      this.mappingVersion += 1;
      updated = true;
      centersUpdated = true;
    }
    if (source.needsUpdate) {
      updated = true;
      centersUpdated = true;
    }
    this.updateWorldMatrix(true, false);
    if (
      !this.hasLastMatrixWorld ||
      !this.lastMatrixWorld.equals(this.matrixWorld)
    ) {
      this.lastMatrixWorld.copy(this.matrixWorld);
      this.hasLastMatrixWorld = true;
      updated = true;
      transformUpdated = true;
    }
    const { r, g, b } = this.recolor;
    const opacity = THREE.MathUtils.clamp(this.opacity, 0, 1);
    const last = this.lastRecolor;
    if (r !== last.x || g !== last.y || b !== last.z || opacity !== last.w) {
      last.set(r, g, b, opacity);
      updated = true;
    }
    const groups = this.collectEditGroups(globalEdits);
    if (shrinkResources && groups.length === 0 && this.sdfEdits) {
      this.sdfEdits.dispose();
      this.sdfEdits = null;
      updated = true;
    } else if (groups.length > 0 && !this.sdfEdits) {
      this.sdfEdits = new SplatEdits({
        maxEdits: groups.length,
        maxSdfs: groups.reduce(
          (total, group) => total + group.selections.length,
          0,
        ),
      });
      updated = true;
    }
    const sdfCoordinateOrigin = this.sdfCoordinateOrigin.setFromMatrixPosition(
      this.matrixWorld,
    );
    if (
      this.sdfEdits?.update(
        groups,
        sdfCoordinateOrigin,
        shrinkResources,
        source.blindFields,
      ).updated
    ) {
      // RGBA-only SDF changes preserve centers and their existing sort order.
      updated = true;
    }
    if (updated) {
      this.version += 1;
      if (centersUpdated || transformUpdated) this.sortVersion += 1;
      if (centersUpdated) this.centerVersion += 1;
    }
  }
  /** Edits applying to this mesh, in order, each with its selections. */
  collectEditGroups(globalEdits) {
    if (!this.editable) return NO_EDIT_GROUPS;
    const local = this.edits;
    // Most meshes have no edits; a mesh without children has none of its own.
    if (
      globalEdits.length === 0 &&
      (local ? local.length === 0 : this.children.length === 0)
    )
      return NO_EDIT_GROUPS;
    const edits = new Set(globalEdits);
    if (local) {
      for (const edit of local) edits.add(edit);
    } else {
      this.traverseVisible((node) => {
        if (node instanceof SplatEdit || node instanceof SplatEditBlind)
          edits.add(node);
      });
    }
    const orderedEdits = Array.from(edits).sort(
      (left, right) => left.ordering - right.ordering,
    );
    return orderedEdits.map((edit) => {
      const explicit = edit instanceof SplatEditBlind ? edit.fields : edit.sdfs;
      const selections = explicit ?? [];
      edit.traverseVisible((node) => {
        if (
          node !== edit &&
          (node instanceof SplatEdit || node instanceof SplatEditBlind)
        ) {
          throw new Error("Edit groups cannot be nested");
        }
        if (
          !explicit &&
          (node instanceof SplatEditSdf || node instanceof SplatEditBlindField)
        )
          selections.push(node);
      });
      return { edit, selections };
    });
  }
  updateVersion({ sort = true } = {}) {
    this.version += 1;
    if (sort) {
      this.sortVersion += 1;
      this.centerVersion += 1;
    }
  }
  updateFadeVersion() {
    this.version += 1;
    this.fadeVersion += 1;
  }
  updateMappingVersion() {
    this.mappingVersion += 1;
    this.updateVersion();
  }
  set needsUpdate(value) {
    if (value) this.updateVersion();
  }
  raycast(raycaster, intersects) {
    if (!wasm.isInitialized() || !this.raycastable || !this.splats) {
      return;
    }
    const { near, far, ray } = raycaster;
    if (
      this.numSplats === 0 ||
      !Number.isFinite(this.minRaycastOpacity) ||
      this.minRaycastOpacity >= 1 ||
      near > far
    ) {
      return;
    }
    const worldToMesh = raycastWorldToMesh.copy(this.matrixWorld).invert();
    const origin = raycastOrigin.copy(ray.origin).applyMatrix4(worldToMesh);
    const direction = raycastDirection
      .copy(ray.direction)
      .applyMatrix3(raycastDirectionMatrix.setFromMatrix4(worldToMesh));
    const buffer = get_raycast_buffer();
    const buffer2 = get_raycast_buffer2();
    const capacity = buffer.length / 4;
    const splats = this.splats;
    if (raycastVisibleIndices.length !== capacity)
      raycastVisibleIndices = new Uint32Array(capacity);
    let count = 0;
    const flush = () => {
      const distances = raycast_splat_buffers(
        origin.x,
        origin.y,
        origin.z,
        direction.x,
        direction.y,
        direction.z,
        this.minRaycastOpacity,
        near,
        far,
        count,
      );
      const hitIndices = get_raycast_indices();
      for (let index = 0; index < distances.length; index += 1) {
        const distance = distances[index];
        const splatIndex = raycastVisibleIndices[hitIndices[index]];
        const hit = {
          distance,
          point: ray.at(distance, new THREE.Vector3()),
          object: this,
          index: splats.getFileIndex(splatIndex),
        };
        intersects.push(hit);
      }
      count = 0;
    };
    const query = new SplatRaycastQuery(origin, direction, near, far);
    splats.forEachRaycastRange(query, (start, length) => {
      for (let base = start; base < start + length; ) {
        const copied = Math.min(capacity - count, start + length - base);
        splats.copySplatRecords(
          buffer.subarray(count * 4),
          buffer2.subarray(count * 4),
          base,
          copied,
        );
        for (let i = 0; i < copied; i++)
          raycastVisibleIndices[count + i] = base + i;
        count += copied;
        base += copied;
        if (count === capacity) flush();
      }
    });
    if (count) flush();
  }
}
