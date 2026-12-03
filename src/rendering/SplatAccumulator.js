import * as THREE from "three";
import { SPLAT_TEX_WIDTH } from "../data/defines.js";
import { PENDING_UPLOADS } from "../data/pendingUploads.js";
import {
  emptySeedTexture,
  emptySplatTexture,
  emptySplatTexture2,
  getTextureSize,
} from "../data/textureLayout.js";
import { SplatEdit, SplatEdits } from "../scene/SplatEdit.js";
import { SplatEditBlind } from "../scene/SplatEditBlind.js";
import { SplatMesh } from "../scene/SplatMesh.js";
import { threeRevision } from "../utils/three.js";
import { decomposeSplatTransform } from "../utils/transforms.js";
import {
  getViews,
  isWebGPURenderer,
  usesNativeWebGPU,
} from "./rendererUtils.js";
import {
  WebGLFallbackAccumulatorGenerator,
  getFallbackModifierGenerator,
} from "./webgl-fallback/AccumulatorGenerator.js";
import {
  createWebGLAccumulatorTarget,
  generateWebGLAccumulator,
  getWebGLGenerateMaterial,
} from "./webgl/AccumulatorGenerator.js";
export class SplatAccumulator {
  constructor(modifierPrograms) {
    // The renderer's shader modifier programs.
    this.modifierPrograms = modifierPrograms;
    this.time = 0;
    this.deltaTime = 0;
    this.viewOrigin = new THREE.Vector3();
    this.previousOrigin = new THREE.Vector3();
    this.viewDirection = new THREE.Vector3();
    this.maxSplats = 0;
    this.numSplats = 0;
    this.target = null;
    this.mapping = [];
    this.version = -1;
    this.mappingVersion = -1;
    this.transformScale = new THREE.Vector3();
    this.transformQuaternion = new THREE.Quaternion();
    this.fallbackGenerator = null;
    // Reused by every prepareGenerate(), which runs each frame.
    this.sceneNodes = {
      layerMask: 0,
      excludedObjects: undefined,
      meshes: [],
      meshCount: 0,
      shownMeshes: [],
      shownCount: 0,
      edits: [],
      editCount: 0,
      uploads: [],
    };
    this.frameContext = {
      time: 0,
      deltaTime: 0,
      globalEdits: this.sceneNodes.edits,
      shrinkResources: false,
    };
    if (threeRevision < 187) {
      throw new Error("Gaussian Splat Lite requires Three.js r187 or above");
    }
  }
  dispose() {
    this.disposeStorage();
    this.mapping = [];
    const nodes = this.sceneNodes;
    nodes.meshes.length = nodes.shownMeshes.length = nodes.edits.length = 0;
    nodes.uploads.length = 0;
    nodes.meshCount = nodes.shownCount = nodes.editCount = 0;
    nodes.excludedObjects = undefined;
    this.numSplats = 0;
    this.version = -1;
    this.mappingVersion = -1;
  }
  disposeStorage() {
    this.target?.dispose();
    this.target = null;
    this.fallbackGenerator?.dispose();
    this.fallbackGenerator = null;
    this.maxSplats = 0;
  }
  getTextures() {
    const textures = this.target?.textures;
    return textures
      ? [textures[0], textures[1]]
      : SplatAccumulator.emptyTextures;
  }
  getStochasticSeeds() {
    return this.target?.textures[2] ?? emptySeedTexture;
  }
  get hasStochasticSeeds() {
    return !!this.target?.textures[2];
  }
  ensureGenerate({
    maxSplats,
    renderer,
    shrinkResources = false,
    stochasticSeeds = false,
  }) {
    if (renderer && usesNativeWebGPU(renderer)) {
      throw new Error(
        "Accumulator texture generation requires a WebGL backend",
      );
    }
    const {
      width,
      height,
      depth,
      maxSplats: capacity,
    } = getTextureSize(Math.max(1, maxSplats), 1);
    const reusable = shrinkResources
      ? capacity === this.maxSplats
      : capacity <= this.maxSplats;
    const fallback = renderer !== undefined && isWebGPURenderer(renderer);
    if (
      this.target &&
      reusable &&
      fallback === (this.fallbackGenerator !== null) &&
      stochasticSeeds === !!this.target.textures[2]
    ) {
      return false;
    }
    // Keep the prepared mapping and versions while replacing only its GPU
    // storage. Full dispose() also severs references to source meshes.
    this.disposeStorage();
    this.maxSplats = capacity;
    this.target = createWebGLAccumulatorTarget(
      width,
      height,
      depth,
      stochasticSeeds,
    );
    if (fallback)
      this.fallbackGenerator = new WebGLFallbackAccumulatorGenerator(
        stochasticSeeds,
      );
    return true;
  }
  prepareUniforms(mesh, uniforms, matrixWorld = mesh.matrixWorld) {
    const source = mesh.splats;
    if (!source) {
      throw new Error("SplatMesh has no source");
    }
    source.setTextureUniforms(uniforms);
    uniforms.modifierParameters.value =
      mesh.shaderModifierStack?.parameters.values;
    uniforms.renderOrigin.value.copy(this.viewOrigin);
    // A mesh keeps its seed when other meshes enter/leave the packed mapping.
    // Combine it on the GPU with the physical source index, before LOD compaction.
    uniforms.stochasticSeedBase.value = mesh.stochasticSeedBase;
    uniforms.numSh.value = Math.min(mesh.maxSh, source.getNumSh());
    uniforms.objectReflected.value = decomposeSplatTransform(
      matrixWorld,
      this.transformScale,
      this.transformQuaternion,
    );
    uniforms.objectBasis.value.setFromMatrix4(matrixWorld);
    uniforms.objectOffset.value.setFromMatrixPosition(matrixWorld);
    // THREE.Vector3 and Matrix4 use JS numbers, so this subtraction happens
    // before the value is narrowed to a float32 WebGL uniform.
    uniforms.objectOffset.value.sub(this.viewOrigin);
    // Apply the mesh transform: centers use the complete affine
    // basis, while splat shape uses the decomposed rotation and positive
    // per-axis scale. This is intentionally an approximation for non-uniform
    // transforms while preserving ordinary scale/quaternion storage and zero
    // scale axes.
    uniforms.objectLnScale.value.set(
      Math.log(this.transformScale.x),
      Math.log(this.transformScale.y),
      Math.log(this.transformScale.z),
    );
    uniforms.objectQuaternion.value.copy(this.transformQuaternion);
    uniforms.recolor.value.set(
      mesh.recolor.r,
      mesh.recolor.g,
      mesh.recolor.b,
      THREE.MathUtils.clamp(mesh.opacity, 0, 1),
    );
    const edits = mesh.sdfEdits;
    const blind =
      (edits?.hasBlind && source.getBlindTexture()) || emptySplatTexture;
    uniforms.blindTexture.value = blind;
    uniforms.blindStride.value = source.maxSplats;
    const blindBits = 11 + Math.ceil(Math.log2(blind.image.height));
    uniforms.blindLayerBits.value = blindBits;
    uniforms.blindLayerMask.value = 2 ** blindBits - 1;
    uniforms.numEdits.value = edits?.numEdits ?? 0;
    uniforms.sdfTexture.value = edits?.sdfTexture ?? SplatEdits.emptyTexture;
    uniforms.editTexture.value = edits?.editTexture ?? SplatEdits.emptyTexture;
  }
  generate({ mesh, base, count, renderer }) {
    if (usesNativeWebGPU(renderer)) {
      throw new Error(
        "Accumulator texture generation requires a WebGL backend",
      );
    }
    if (base + count > this.maxSplats) {
      throw new Error("Splat generation range exceeds accumulator capacity");
    }
    if (!this.target) throw new Error("Accumulator target is not initialized");
    const needsSeeds = !!this.target.textures[2];
    const stack = mesh.shaderModifierStack;
    if (isWebGPURenderer(renderer)) {
      if (!this.fallbackGenerator)
        throw new Error("WebGL fallback accumulator is not initialized");
      const generator = stack
        ? this.modifierPrograms.acquire(stack, (program) =>
            getFallbackModifierGenerator(needsSeeds, program),
          )
        : this.fallbackGenerator;
      this.prepareUniforms(mesh, generator.uniforms);
      generator.generate({ renderer, target: this.target, base, count });
      return;
    }
    const material = stack
      ? this.modifierPrograms.acquire(stack, (program) =>
          getWebGLGenerateMaterial(needsSeeds, program),
        )
      : getWebGLGenerateMaterial(needsSeeds);
    this.prepareUniforms(mesh, material.uniforms);
    generateWebGLAccumulator(
      { renderer, target: this.target, base, count },
      material,
    );
  }
  refreshMeshChanges(renderer) {
    let changed = false;
    for (const entry of this.mapping) {
      const { node, base, count } = entry;
      if (
        entry.version === node.version ||
        !(node.opacity > 0) ||
        entry.mappingVersion !== node.mappingVersion ||
        !canReuseMeshOrder(entry, node)
      )
        continue;
      this.generate({ mesh: node, base, count, renderer });
      // Keep the pose and sortVersion paired with the in-flight worker request.
      entry.version = node.version;
      changed = true;
    }
    if (changed) this.version++;
    return changed;
  }
  updateMeshes({
    renderer,
    scene,
    timer,
    layerCamera,
    frameCallbacks,
    shrinkResources,
    excludedObjects,
  }) {
    this.time = timer.getElapsed();
    this.deltaTime = timer.getDelta();
    // Meshes on any eye's layers draw in both eyes; each eye's projection
    // still culls to its own view.
    let layerMask = 0;
    for (const view of getViews(layerCamera)) layerMask |= view.layers.mask;
    // One walk finds models and edits; capture exclusions apply only to models.
    const nodes = this.sceneNodes;
    const native = usesNativeWebGPU(renderer);
    nodes.keepSortCenters = !native;
    nodes.layerMask = layerMask;
    nodes.excludedObjects = excludedObjects;
    nodes.meshCount = nodes.shownCount = nodes.editCount = 0;
    nodes.uploads.length = 0;
    collectSceneNodes(scene, true, false, false, nodes);
    // Streaming storage uploads as written, before its batch joins the scene.
    for (const queue of nodes.uploads) {
      for (const source of queue) source.uploadPending(renderer);
      queue.clear();
    }
    nodes.uploads.length = 0;
    const { meshes, shownMeshes, edits } = nodes;
    const meshCount = nodes.meshCount;
    meshes.length = meshCount;
    shownMeshes.length = nodes.shownCount;
    edits.length = nodes.editCount;
    const frameContext = this.frameContext;
    frameContext.time = this.time;
    frameContext.deltaTime = this.deltaTime;
    frameContext.shrinkResources = shrinkResources;
    let sceneMayChange = false;
    for (let index = 0; index < meshCount; index++) {
      const mesh = meshes[index];
      if (
        (frameCallbacks && mesh.onFrame != null) ||
        mesh.frameUpdate !== SplatMesh.prototype.frameUpdate
      )
        sceneMayChange = true;
      mesh.frameUpdate(frameContext, frameCallbacks);
    }
    return sceneMayChange;
  }
  prepareGenerate({
    renderer,
    scene,
    timer,
    camera,
    layerCamera = camera,
    previous,
    frameCallbacks = true,
    shrinkResources = false,
    excludedObjects,
  }) {
    // Preserve the previous metadata before replacing this accumulator's
    // mapping. Native WebGPU prepares this metadata in place, so reading these
    // values later would compare the new mapping with itself and suppress
    // required updates.
    const previousMapping = previous.mapping;
    const previousCount = previousMapping.length;
    const previousVersion = previous.version;
    const previousMappingVersion = previous.mappingVersion;
    const previousOrigin = this.previousOrigin.copy(previous.viewOrigin);
    this.viewOrigin.setFromMatrixPosition(camera.matrixWorld);
    this.viewDirection
      .setFromMatrixColumn(camera.matrixWorld, 2)
      .normalize()
      .negate();
    const sceneMayChange = this.updateMeshes({
      renderer,
      scene,
      timer,
      layerCamera,
      frameCallbacks,
      shrinkResources,
      excludedObjects,
    });
    const nodes = this.sceneNodes;
    const shownMeshes = nodes.shownMeshes;
    // A frame callback or custom frame update may have changed visibility or membership.
    if (sceneMayChange) {
      nodes.shownCount = 0;
      collectShownMeshes(scene, nodes);
      shownMeshes.length = nodes.shownCount;
    }
    const native = usesNativeWebGPU(renderer);
    // Native WebGPU prepares in place: `previous` is this accumulator, so read
    // each previous entry before writing the new one over it.
    const mapping = this.mapping;
    let maxSplats = 0;
    let mapped = 0;
    let splatsUpdated = false;
    let mappingUpdated = false;
    let canReuseOrder = true;
    let sortUpdated = false;
    this.numSplats = 0;
    for (let index = 0; index < shownMeshes.length; index++) {
      const node = shownMeshes[index];
      if (!node.splats || !(node.opacity > 0)) continue;
      const count = node.numSplats;
      // Meshes without data reserve no range: native sorting reads every
      // index below numSplats.
      if (count <= 0) continue;
      setKeepSortCenters(node.splats.sortCenterOwner, !native);
      const base = maxSplats;
      maxSplats += native
        ? count
        : Math.ceil(count / SPLAT_TEX_WIDTH) * SPLAT_TEX_WIDTH;
      const last = previousMapping[mapped];
      mappingUpdated ||=
        last?.node !== node ||
        last.base !== base ||
        last.count !== count ||
        last.mappingVersion !== node.mappingVersion;
      if (!mappingUpdated) {
        splatsUpdated ||= last.version !== node.version;
        sortUpdated ||= last.sortVersion !== node.sortVersion;
        canReuseOrder &&= canReuseMeshOrder(last, node);
      }
      // Reuse pose snapshots when native WebGPU rebuilds this mapping in place.
      mapping[mapped] ??= { matrixWorld: new THREE.Matrix4() };
      const entry = mapping[mapped];
      entry.node = node;
      entry.matrixWorld.copy(node.matrixWorld);
      entry.source = node.splats;
      entry.version = node.version;
      entry.fadeVersion = node.fadeVersion;
      entry.sortVersion = node.sortVersion;
      entry.centerVersion = node.centerVersion;
      entry.mappingVersion = node.mappingVersion;
      entry.base = base;
      entry.count = count;
      mapped++;
      this.numSplats = base + count;
    }
    mapping.length = mapped;
    if (mapped !== previousCount) mappingUpdated = true;
    sortUpdated ||= mappingUpdated;
    splatsUpdated ||= mappingUpdated;
    const shViewChanged =
      !this.viewOrigin.equals(previousOrigin) && hasViewDependentColor(mapping);
    this.version = previousVersion + (splatsUpdated || shViewChanged ? 1 : 0);
    this.mappingVersion = previousMappingVersion + (mappingUpdated ? 1 : 0);
    return {
      version: this.version,
      sortUpdated,
      compatibleMeshChanges: splatsUpdated && !mappingUpdated && canReuseOrder,
      requiredMaxSplats: getTextureSize(
        Math.max(1, maxSplats),
        native ? 256 : 1,
      ).maxSplats,
      generate: (shrinkResources = false, stochasticSeeds = false) => {
        this.ensureGenerate({
          maxSplats,
          renderer,
          shrinkResources,
          stochasticSeeds,
        });
        for (const { node, base, count } of this.mapping) {
          this.generate({ mesh: node, base, count, renderer });
        }
      },
    };
  }
  static emptyTexture = emptySplatTexture;
  static emptyTextures = [SplatAccumulator.emptyTexture, emptySplatTexture2];
}
// Each load belongs to one backend; WebGL display and capture share its snapshots.
function setKeepSortCenters(owner, keep) {
  if (owner.keepSortCenters === keep) return;
  if (owner.keepSortCenters !== undefined)
    throw new Error(
      "Reload the splat source when switching between native WebGPU and WebGL.",
    );
  owner.keepSortCenters = keep;
  if (!keep) owner.discardSortCenters();
}
/**
 * Collects, in scene order: Splat meshes on the layers, those of them whose
 * ancestors are all visible, and visible edits outside any Splat mesh.
 * Excluded subtrees still contribute global edits, matching display rendering.
 * Pending streaming uploads are collected regardless of visibility.
 */
function collectSceneNodes(
  node,
  parentVisible,
  insideMesh,
  parentExcluded,
  nodes,
) {
  const visible = parentVisible && node.visible !== false;
  const excluded = parentExcluded || nodes.excludedObjects?.has(node) === true;
  const isMesh = node instanceof SplatMesh;
  const uploads = node[PENDING_UPLOADS];
  if (uploads) {
    setKeepSortCenters(uploads, nodes.keepSortCenters);
    if (uploads.size) nodes.uploads.push(uploads);
  }
  if (isMesh) {
    if (!excluded && (nodes.layerMask & node.layers.mask) !== 0) {
      nodes.meshes[nodes.meshCount++] = node;
      if (visible) nodes.shownMeshes[nodes.shownCount++] = node;
    }
  } else if (
    visible &&
    !insideMesh &&
    (node instanceof SplatEdit || node instanceof SplatEditBlind)
  ) {
    nodes.edits[nodes.editCount++] = node;
  }
  const children = node.children;
  for (let index = 0, length = children.length; index < length; index++) {
    collectSceneNodes(
      children[index],
      visible,
      insideMesh || isMesh,
      excluded,
      nodes,
    );
  }
}
function collectShownMeshes(node, nodes) {
  if (node.visible === false || nodes.excludedObjects?.has(node)) return;
  if (node instanceof SplatMesh && (nodes.layerMask & node.layers.mask) !== 0) {
    nodes.shownMeshes[nodes.shownCount++] = node;
  }
  const children = node.children;
  for (let index = 0, length = children.length; index < length; index++) {
    collectShownMeshes(children[index], nodes);
  }
}
function canReuseMeshOrder(entry, node) {
  return (
    entry.source === node.splats &&
    entry.centerVersion === node.centerVersion &&
    entry.fadeVersion === node.fadeVersion
  );
}
function hasViewDependentColor(mapping) {
  for (const { node, source } of mapping) {
    if (node.maxSh > 0 && source.getNumSh() > 0) return true;
  }
  return false;
}
