import * as THREE from "three";
import { SPLAT_TEX_WIDTH } from "../data/defines.js";
import { IndexedSplats } from "../data/IndexedSplats.js";
import { PENDING_UPLOADS } from "../data/pendingUploads.js";
import {
  emptySeedTexture,
  emptySplatTexture,
  emptySplatTexture2,
} from "../data/textureLayout.js";
import { SplatEdit, SplatEditTexture } from "../scene/SplatEdit.js";
import { SplatEditBlind } from "../scene/SplatEditBlind.js";
import { SplatMesh } from "../scene/SplatMesh.js";
import { getViews } from "../utils/cameraViews.js";
import { threeRevision } from "../utils/three.js";
import { decomposeSplatTransform } from "../utils/transforms.js";
import { isWebGPURenderer, usesNativeWebGPU } from "./rendererUtils.js";
import { getSplatTextureSize } from "./splatLayout.js";
import {
  createWebGLAccumulatorTarget,
  getWebGLGenerateMaterial,
  renderAccumulatorRange,
} from "./webgl/AccumulatorGenerator.js";
import { withWebGLTarget } from "./webgl/textureUtils.js";
import {
  WebGLFallbackAccumulatorGenerator,
  getFallbackModifierGenerator,
} from "./webgl-fallback/AccumulatorGenerator.js";

const viewVector = new THREE.Vector3();

export class SplatAccumulator {
  constructor(modifierPrograms, limits) {
    this.limits = limits;
    // The renderer's shader modifier programs.
    this.modifierPrograms = modifierPrograms;
    this.time = 0;
    this.deltaTime = 0;
    this.viewOrigin = new THREE.Vector3();
    this.previousOrigin = new THREE.Vector3();
    this.viewDirection = new THREE.Vector3();
    this.numSplats = 0;
    this.target = null;
    this.sortRadial = false;
    this.mapping = [];
    this.version = -1;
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
  }
  disposeStorage() {
    this.target?.dispose();
    this.target = null;
    this.fallbackGenerator?.dispose();
    this.fallbackGenerator = null;
  }
  get maxSplats() {
    const target = this.target;
    return target ? target.width * target.height * target.depth : 0;
  }
  get sortDepth() {
    return this.target?.textures[2] ?? null;
  }
  get hasStochasticSeeds() {
    return !!this.target?.textures[3];
  }
  swapStorage(other) {
    const { target, fallbackGenerator } = this;
    this.target = other.target;
    this.fallbackGenerator = other.fallbackGenerator;
    other.target = target;
    other.fallbackGenerator = fallbackGenerator;
  }
  bindTextures(uniforms) {
    const textures = this.target?.textures;
    if (this.target) {
      const { width, height, depth } = this.target;
      uniforms.splatLayout.value.set(width, height, depth, Math.log2(width));
    }
    uniforms.splats.value = textures?.[0] ?? emptySplatTexture;
    uniforms.splats2.value = textures?.[1] ?? emptySplatTexture2;
    uniforms.stochasticSeeds.value = textures?.[3] ?? emptySeedTexture;
  }
  generateAll(
    { renderer, shrinkResources },
    stochasticSeeds,
    sortRadial,
    capacity,
    reused,
  ) {
    if (usesNativeWebGPU(renderer)) {
      throw new Error(
        "Accumulator texture generation requires a WebGL backend",
      );
    }

    this.sortRadial = sortRadial;
    if (
      stochasticSeeds !== this.hasStochasticSeeds ||
      (shrinkResources && !this.numSplats)
    )
      this.disposeStorage();
    if (!this.numSplats) return;

    // Match source rows even when several meshes share the accumulator.
    const { width, height, depth } = getSplatTextureSize(
      capacity,
      this.limits,
      SPLAT_TEX_WIDTH,
    );
    if (this.target) this.target.setSize(width, height, depth);
    else
      this.target = createWebGLAccumulatorTarget(
        width,
        height,
        depth,
        stochasticSeeds,
      );

    const sameView =
      reused &&
      this.viewOrigin.equals(reused.viewOrigin) &&
      (this.sortRadial || this.viewDirection.equals(reused.viewDirection));
    withWebGLTarget(renderer, () => {
      for (let i = 0; i < this.mapping.length; i++) {
        const entry = this.mapping[i];
        if (sameView && entry.version === reused.mapping[i].renderedVersion) {
          entry.pickReader = reused.mapping[i].pickReader;
          continue;
        }
        this.generate(entry, renderer);
      }
    });
  }
  prepareUniforms(mesh, uniforms, matrixWorld = mesh.matrixWorld) {
    const source = mesh.splats;
    if (!source) {
      throw new Error("SplatMesh has no source");
    }
    source.setTextureUniforms(uniforms, this.limits.maxTextureDimension2D);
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
    const editTexture = mesh.editTexture;
    const blind =
      (editTexture?.hasBlind && source.getBlindTexture()) || emptySplatTexture;
    uniforms.blindTexture.value = blind;
    uniforms.blindStride.value = source.maxSplats;
    const blindBits = 11 + Math.ceil(Math.log2(blind.image.height));
    uniforms.blindLayerBits.value = blindBits;
    uniforms.blindLayerMask.value = 2 ** blindBits - 1;
    uniforms.numEdits.value = editTexture?.numEdits ?? 0;
    uniforms.editTexture.value =
      editTexture?.texture ?? SplatEditTexture.emptyTexture;
  }
  generate(entry, renderer) {
    const { node: mesh, base, count } = entry;
    if (!this.target) throw new Error("Accumulator target is not initialized");
    if (base + count > this.maxSplats) {
      throw new Error("Splat generation range exceeds accumulator capacity");
    }

    const needsSeeds = this.hasStochasticSeeds;
    const stack = mesh.shaderModifierStack;
    const fallback = isWebGPURenderer(renderer);
    let generator;
    if (stack) {
      const getGenerator = fallback
        ? getFallbackModifierGenerator
        : getWebGLGenerateMaterial;
      generator = this.modifierPrograms.acquire(stack, (program) =>
        getGenerator(needsSeeds, program),
      );
    } else if (fallback) {
      this.fallbackGenerator ??= new WebGLFallbackAccumulatorGenerator(
        needsSeeds,
      );
      generator = this.fallbackGenerator;
    } else {
      generator = getWebGLGenerateMaterial(needsSeeds);
    }

    const { uniforms } = generator;
    this.prepareUniforms(mesh, uniforms);
    // Streaming selection can change before the next WebGL order is ready.
    entry.pickReader =
      entry.source instanceof IndexedSplats
        ? entry.source.createPickReader()
        : undefined;
    uniforms.sortDirection.value.copy(this.viewDirection);
    uniforms.sortRadial.value = this.sortRadial;
    renderAccumulatorRange(renderer, this.target, entry, generator);
  }
  matchesView(camera, radial = false) {
    const { matrixWorld } = camera;
    return (
      this.viewOrigin.equals(viewVector.setFromMatrixPosition(matrixWorld)) &&
      (radial ||
        this.viewDirection.equals(
          viewVector.setFromMatrixColumn(matrixWorld, 2).normalize().negate(),
        ))
    );
  }
  matchesSort(camera, shownMeshes) {
    return (
      this.matchesView(camera, this.sortRadial) &&
      matchesMapping(this.mapping, shownMeshes, true)
    );
  }
  refreshMeshChanges(renderer, shownMeshes) {
    let changed = false;
    let canFade;
    for (const entry of this.mapping) {
      const { node } = entry;
      if (
        entry.renderedVersion === node.version ||
        !(node.opacity > 0) ||
        !canReuseMeshOrder(entry)
      )
        continue;
      // A fade can span batches. Never fade out one side before the other is drawable.
      if (entry.fadeVersion !== node.fadeVersion) {
        canFade ??= !!shownMeshes && matchesMapping(this.mapping, shownMeshes);
        if (!canFade) continue;
      }

      withWebGLTarget(renderer, () => this.generate(entry, renderer));
      // Keep the sort snapshot intact so a modifier change schedules another sort.
      entry.renderedVersion = node.version;
      entry.fadeVersion = node.fadeVersion;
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
    nodes.layerMask = layerMask;
    nodes.excludedObjects = excludedObjects;
    nodes.meshCount = nodes.shownCount = nodes.editCount = 0;
    nodes.uploads.length = 0;
    collectSceneNodes(scene, true, false, false, nodes);
    // Streaming storage uploads as written, before its batch joins the scene.
    for (const queue of nodes.uploads) queue.upload(renderer);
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

    // A frame callback or custom frame update may have changed visibility or membership.
    if (sceneMayChange) {
      nodes.shownCount = 0;
      collectShownMeshes(scene, nodes);
      shownMeshes.length = nodes.shownCount;
    }
    return shownMeshes;
  }
  prepareGenerate(frame) {
    const { camera, previous } = frame;
    // Preserve the previous metadata before replacing this accumulator's
    // mapping. Native WebGPU prepares this metadata in place, so reading these
    // values later would compare the new mapping with itself and suppress
    // required updates.
    const previousMapping = previous.mapping;
    const previousCount = previousMapping.length;
    const previousVersion = previous.version;
    const previousOrigin = this.previousOrigin.copy(previous.viewOrigin);
    this.viewOrigin.setFromMatrixPosition(camera.matrixWorld);
    this.viewDirection
      .setFromMatrixColumn(camera.matrixWorld, 2)
      .normalize()
      .negate();
    const shownMeshes = this.updateMeshes(frame);
    const native = usesNativeWebGPU(frame.renderer);
    // Native WebGPU prepares in place: `previous` is this accumulator, so read
    // each previous entry before writing the new one over it.
    const mapping = this.mapping;
    let mapped = 0;
    let splatsUpdated = false;
    let mappingUpdated = false;
    let canReuseOrder = true;
    let sortUpdated = false;
    this.numSplats = 0;
    for (let index = 0; index < shownMeshes.length; index++) {
      const node = shownMeshes[index];
      if (!isMappedMesh(node)) continue;
      const count = node.numSplats;
      const base = this.numSplats;
      const last = previousMapping[mapped];
      mappingUpdated ||=
        last?.node !== node ||
        last.count !== count ||
        last.mappingVersion !== node.mappingVersion;
      if (!mappingUpdated) {
        const changed = last.version !== node.version;
        splatsUpdated ||= changed;
        // A modifier can use edited RGBA to move a Splat. Removing it also
        // restores the original center.
        sortUpdated ||=
          last.sortVersion !== node.sortVersion ||
          (changed && (last.hasModifier || !!node.shaderModifierStack));
        canReuseOrder &&= sameCenters(last);
      }
      mapping[mapped] ??= native ? { matrixWorld: new THREE.Matrix4() } : {};
      const entry = mapping[mapped];
      entry.node = node;
      entry.matrixWorld?.copy(node.matrixWorld);
      entry.source = node.splats;
      entry.version = node.version;
      entry.renderedVersion = node.version;
      entry.fadeVersion = node.fadeVersion;
      entry.hasModifier = !!node.shaderModifierStack;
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
    splatsUpdated ||= mappingUpdated;
    const shViewChanged =
      !this.viewOrigin.equals(previousOrigin) && hasViewDependentColor(mapping);
    this.version = previousVersion + (splatsUpdated || shViewChanged ? 1 : 0);

    return { sortUpdated, canReuseOrder: !mappingUpdated && canReuseOrder };
  }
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
  if (uploads) nodes.uploads.push(uploads);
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
function isMappedMesh(node) {
  return node.splats && node.opacity > 0 && node.numSplats > 0;
}
function matchesMapping(mapping, shownMeshes, checkVersion = false) {
  let index = 0;
  for (const node of shownMeshes) {
    if (!isMappedMesh(node)) continue;
    const entry = mapping[index++];
    if (
      entry?.node !== node ||
      entry.count !== node.numSplats ||
      (checkVersion && entry.version !== node.version) ||
      !canReuseMeshOrder(entry)
    )
      return false;
  }
  return index === mapping.length;
}
function canReuseMeshOrder(entry) {
  return (
    entry.mappingVersion === entry.node.mappingVersion && sameCenters(entry)
  );
}
function sameCenters(entry) {
  const { node } = entry;
  return (
    entry.source === node.splats && entry.centerVersion === node.centerVersion
  );
}
function hasViewDependentColor(mapping) {
  for (const { node, source } of mapping) {
    if (node.maxSh > 0 && source.getNumSh() > 0) return true;
  }
  return false;
}
