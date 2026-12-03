import * as THREE from "three";
import { SplatWorker } from "../runtime/SplatWorker.js";
import { resolveTimer } from "../utils/three.js";
import { MaterialState } from "./MaterialState.js";
import { SortCenterCache } from "./SortCenterCache.js";
import { SplatAccumulator } from "./SplatAccumulator.js";
import { SplatGeometry } from "./SplatGeometry.js";
import { SplatModifierStack } from "./SplatModifierStack.js";
import { SplatParameters } from "./SplatParameters.js";
import { configureSplatOutput, createSplatBackend } from "./backend.js";
import {
  assertSupportedRenderer,
  getMeanViewPose,
  getRenderFrame,
  getViews,
  isWebGPURenderer,
} from "./rendererUtils.js";
import { DEFAULT_MIN_ALPHA, makeSplatUniforms } from "./uniforms.js";
const renderToViewScaleTmp = new THREE.Vector3();
const renderToViewMatrixTmp = new THREE.Matrix4();
const renderTranslationTmp = new THREE.Matrix4();
const headPositionTmp = new THREE.Vector3();
const headTargetTmp = new THREE.Vector3();
const UNSUPPORTED_CAMERA =
  "GaussianSplatRenderer draws ArrayCamera only for WebXR; render other views with separate cameras";
/**
 * Whether the camera is the WebXR camera or one of its eyes. Presenting alone
 * is not enough: Three draws render targets with the caller's camera when
 * xr.enabled is off, and WebGPURenderer whenever the target is not its output.
 */
function isXRCamera(camera, renderer) {
  if (!renderer.xr.isPresenting) return false;
  const xrCamera = renderer.xr.getCamera();
  return camera === xrCamera || xrCamera.cameras.includes(camera);
}
/**
 * Multiple views are drawn only as WebXR eyes. Classic WebGL draws each view
 * of an ArrayCamera separately, as a camera with a viewport.
 */
function isSupportedCamera(camera, renderer) {
  return (
    isXRCamera(camera, renderer) ||
    (!camera.isArrayCamera && camera.viewport === undefined)
  );
}
function assertSupportedCamera(camera, renderer) {
  if (!isSupportedCamera(camera, renderer)) throw new Error(UNSUPPORTED_CAMERA);
}
// Average (uniform) world scale of a camera, read without updating it.
function getCameraWorldScale(camera) {
  const scale = renderToViewScaleTmp.setFromMatrixScale(camera.matrixWorld);
  return (scale.x + scale.y + scale.z) / 3;
}
export class GaussianSplatRenderer extends THREE.Mesh {
  constructor(options) {
    if (!options?.renderer) {
      throw new Error("renderer is required in GaussianSplatRenderer options");
    }
    assertSupportedRenderer(options.renderer);
    const uniforms = GaussianSplatRenderer.makeUniforms();
    const premultipliedAlpha = options.premultipliedAlpha ?? true;
    const stochastic = options.stochastic ?? false;
    const backend = createSplatBackend(options.renderer, uniforms, {
      premultipliedAlpha,
      transparent: options.transparent ?? true,
      depthTest: options.depthTest ?? true,
      depthWrite: options.depthWrite ?? false,
    });
    const geometries = [new SplatGeometry(), new SplatGeometry(true)];
    const geometry = geometries[Number(stochastic)];
    const material = backend.selectMaterial(stochastic);
    super(geometry, material);
    this.geometries = geometries;
    this.materialState = new MaterialState(material);
    /** @internal False for a second renderer on the same scene, so each `onFrame` runs once per frame. */
    this.frameCallbacks = true;
    this.renderSize = new THREE.Vector2();
    /**
     * Noise pattern index, wrapped to uint32. Each value selects an independent
     * pattern. Disable autoAdvanceStochasticSample for manual control.
     */
    this.stochasticSample = 0;
    this.lastFrame = -1;
    this.updateTimeoutId = -1;
    this.orderingBuffer = new Uint32Array(0);

    // Mean pose of the WebXR eyes; see getGenerationCamera().
    this.headCamera = new THREE.PerspectiveCamera();
    this.maxSplats = 0;
    this.activeSplats = 0;
    this.accumulators = [];
    this.sorting = false;
    this.sortDirty = false;
    this.lastSortTime = 0;
    this.sortWorker = null;
    this.sortedCenter = new THREE.Vector3().setScalar(Number.NEGATIVE_INFINITY);
    this.sortedDir = new THREE.Vector3().setScalar(0);
    this.sortCenterCache = new SortCenterCache();
    this.sortStateDirty = true;
    this.updateRunning = false;
    this.updatePromise = Promise.resolve();
    this.queuedUpdate = null;
    this.disposed = false;
    this.unsupportedCameraReported = false;
    this.reportedRenderError = "";
    this.viewportSize = new THREE.Vector4();
    this.renderer = options.renderer;
    this.backend = backend;
    this.modifierParameters = new SplatParameters();
    this.renderModifierStack = null;
    this.modifierScene = null;
    this.pendingModifierMaterials = null;
    this.onMeshModifierChanged = () => this.setDirty();
    this.ownsRenderModifier = false;
    this.uniforms = uniforms;
    this.sortedBlending = material.blending;
    this._depthTest = options.depthTest ?? true;
    this._depthWrite = options.depthWrite ?? false;
    this._premultipliedAlpha = premultipliedAlpha;
    this._encodeLinear = options.encodeLinear;
    this._transparent = options.transparent ?? true;
    this._stochastic = stochastic;
    this.autoAdvanceStochasticSample =
      options.autoAdvanceStochasticSample ?? true;

    this.stochasticFrame = stochastic;
    this.applyMaterialState(this.stochasticFrame);
    // Disable frustum culling because we want to always draw them all
    // and cull Gsplats individually in the shader
    this.frustumCulled = false;
    // By default GaussianSplatRenderer will only render for layer 0
    // this.layers.enableAll();
    // gaussianSplatRendererInstance = this;
    this.onDirty = options.onDirty;
    this.dirty = true;
    this.autoUpdate = options.autoUpdate ?? true;
    this.preUpdate = options.preUpdate ?? true;
    this.maxStdDev = options.maxStdDev ?? Math.sqrt(8.0);
    this.minPixelRadius = options.minPixelRadius ?? 1.0;
    this.minAlpha = options.minAlpha ?? DEFAULT_MIN_ALPHA;
    this.preBlurAmount = options.preBlurAmount ?? 0.3;
    this.blurAmount = options.blurAmount ?? 0.0;
    this.clipXY = options.clipXY ?? 1.25;
    this.focalAdjustment = options.focalAdjustment ?? 2.0;
    this.sortRadial = options.sortRadial ?? false;
    this._fastSort = options.fastSort ?? true;
    this.minSortIntervalMs = options.minSortIntervalMs ?? 0;
    const { timer, ownsTimer } = resolveTimer(options.timer);
    this.timer = timer;
    this.ownsTimer = ownsTimer;
    this.display = new SplatAccumulator();
    this.current = this.display;
    if (backend.kind !== "webgpu") {
      this.accumulators.push(new SplatAccumulator());
    }
    if (backend.kind === "webgpu") {
      backend.projection.ready.then(() => {
        if (!this.disposed) this.setDirty();
      });
      // XR session end can reclaim the second eye's work storage.
      backend.projection.onViewsReleased = () => {
        if (!this.disposed) this.setDirty();
      };
    }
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
  get renderModifiers() {
    return [...(this.renderModifierStack?.items ?? [])];
  }
  setRenderModifiers(modifiers) {
    const next = SplatModifierStack.replace(
      this.renderModifierStack,
      modifiers,
      this.modifierParameters,
      () => this.setDirty(),
    );
    if (next === this.renderModifierStack) return;
    try {
      this.bindRenderModifier(next, true);
    } catch (error) {
      if (this.renderModifierStack !== next) next?.dispose();
      throw error;
    }
  }
  setModifierScene(scene) {
    if (scene === this.modifierScene) return;
    this.modifierScene?.removeEventListener(
      "splatModifierChanged",
      this.onMeshModifierChanged,
    );
    this.modifierScene = scene;
    scene?.addEventListener("splatModifierChanged", this.onMeshModifierChanged);
  }
  bindRenderModifier(next, owned = false) {
    if (this.renderModifierStack === next) return;
    const backend = this.backend;
    if (backend.kind === "webgpu") {
      if (next?.items.some(({ options }) => !options.tsl && !options.wgsl))
        throw new Error(
          "The render splat modifier needs WGSL or TSL for native WebGPU",
        );
      backend.projection.setRenderModifier(next);
    } else {
      const sorted = backend.createMaterial(false, next);
      const stochastic = backend.createMaterial(true, next);
      this.disposePendingModifierMaterials();
      this.pendingModifierMaterials = { sorted, stochastic };
    }
    if (this.ownsRenderModifier) this.renderModifierStack.dispose();
    this.renderModifierStack = next;
    this.ownsRenderModifier = owned && next !== null;
    this.syncDrawState();
    this.setDirty();
  }
  disposePendingModifierMaterials() {
    this.pendingModifierMaterials?.sorted.dispose();
    this.pendingModifierMaterials?.stochastic.dispose();
    this.pendingModifierMaterials = null;
  }
  applyPendingModifierMaterials() {
    const pending = this.pendingModifierMaterials;
    if (!pending) return false;
    // A sort in flight can still publish current after this frame.
    if (
      this.renderModifierStack?.useSeed &&
      [this.display, this.current].some(
        (accumulator) =>
          accumulator.numSplats > 0 && !accumulator.target?.textures[2],
      )
    )
      return false;
    const backend = this.backend;
    const oldSorted = backend.sortedMaterial;
    const oldStochastic = backend.stochasticMaterial;
    backend.sortedMaterial = pending.sorted;
    backend.stochasticMaterial = pending.stochastic;
    this.pendingModifierMaterials = null;
    // Three can still draw these materials from the current render list.
    queueMicrotask(() => {
      oldSorted.dispose();
      oldStochastic.dispose();
    });
    return true;
  }
  raycast(_raycaster, _intersects) {}
  static makeUniforms() {
    return makeSplatUniforms();
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.setModifierScene(null);
    this.queuedUpdate = null;
    clearTimeout(this.updateTimeoutId);
    this.updateTimeoutId = -1;
    super.dispose();
    // The sources outlive this renderer: its sort worker hands their buffers back.
    if (this.sortWorker) void this.sortCenterCache.close(this.sortWorker);
    this.sortWorker = null;
    this.orderingBuffer = new Uint32Array(0);

    this.maxSplats = 0;
    this.activeSplats = 0;
    if (this.ownsRenderModifier) this.renderModifierStack.dispose();
    this.renderModifierStack = null;
    this.disposePendingModifierMaterials();
    this.backend.dispose();
    this.uniforms.stochasticNoise.value.dispose();
    const accumulators = new Set();
    accumulators.add(this.display);
    accumulators.add(this.current);
    for (const accumulator of this.accumulators) {
      accumulators.add(accumulator);
    }
    for (const accumulator of accumulators) {
      accumulator.dispose();
    }
    this.accumulators.length = 0;
    for (const geometry of this.geometries) geometry.dispose();
  }
  /** Native WebGPU sorts on the GPU before drawing; WebGL sorts in a worker. */
  get synchronousSort() {
    return this.backend.kind === "webgpu";
  }
  setDirty() {
    if (!this.dirty) {
      this.dirty = true;
      this.onDirty?.();
    }
  }
  takeAccumulator() {
    return this.accumulators.pop() ?? new SplatAccumulator();
  }
  releaseAccumulator(accumulator) {
    this.accumulators.push(accumulator);
  }
  disposeOversizedAccumulators(maxSplats) {
    for (const accumulator of this.accumulators) {
      if (accumulator.maxSplats > maxSplats) accumulator.dispose();
    }
  }
  /**
   * Draw stochastically exactly while the displayed accumulator was generated
   * for it. A sorted accumulator may also carry seeds for a render modifier.
   * WebGL backends switch modes
   * once an update for the new mode is displayed. Native WebGPU switches at
   * the update boundary too, keeping mode changes outside an active draw.
   */
  syncDrawState() {
    const replaced = this.applyPendingModifierMaterials();
    const active =
      this.backend.kind === "webgpu" || this.display.numSplats === 0
        ? this._stochastic
        : this.display.hasStochasticSeeds;
    if (!replaced && active === this.stochasticFrame) return;
    this.stochasticFrame = active;
    this.geometry = this.geometries[Number(active)];
    const material = this.backend.selectMaterial(active);
    this.applyMaterialState(active, material);
    this.material = material;
    if (replaced) this.materialState = new MaterialState(material);
    this.setDirty();
  }
  applyMaterialState(stochasticActive, material = this.material) {
    this.materialState.sync(material, this.material);
    const wasOpaque = isOpaqueMaterial(material);
    material.transparent = stochasticActive ? false : this._transparent;
    material.blending = stochasticActive
      ? THREE.NoBlending
      : this.sortedBlending;
    material.depthTest = stochasticActive ? true : this._depthTest;
    material.depthWrite = stochasticActive ? true : this._depthWrite;
    if (
      material.premultipliedAlpha !== this._premultipliedAlpha ||
      wasOpaque !== isOpaqueMaterial(material)
    ) {
      material.premultipliedAlpha = this._premultipliedAlpha;
      material.needsUpdate = true;
    }
    this.materialState.record(material);
  }
  runAutomaticUpdate(request, insideDraw = false) {
    try {
      void this.updateInternal(request, insideDraw, true).catch((error) =>
        this.reportRenderError(error),
      );
    } catch (error) {
      this.reportRenderError(error);
    }
  }
  reportRenderError(error) {
    const message = String(error);
    if (message !== this.reportedRenderError) {
      this.reportedRenderError = message;
      console.error("Gaussian Splat render failed", error);
    }
  }
  onBeforeRender(renderer, scene, camera) {
    try {
      this.prepareDraw(renderer, scene, camera);
    } catch (error) {
      this.reportRenderError(error);
      this.geometry.setIndirect(null);
      this.geometry.instanceCount = 0;
      this.dirty = false;
    } finally {
      // Generation can render nested quads, advancing Three's render counter.
      this.lastFrame = getRenderFrame(renderer);
    }
  }
  prepareDraw(renderer, scene, camera) {
    if (!isSupportedCamera(camera, renderer)) {
      // Throwing here would leave Three.js mid-render; skip this draw instead.
      if (!this.unsupportedCameraReported) {
        this.unsupportedCameraReported = true;
        console.error(UNSUPPORTED_CAMERA);
      }
      this.geometry.setIndirect(null);
      this.geometry.instanceCount = 0;
      return;
    }
    const material = this.material;
    const frame = getRenderFrame(renderer);
    const isNewFrame = frame !== this.lastFrame;
    this.lastFrame = frame;
    if (isNewFrame) {
      if (this.autoAdvanceStochasticSample && this.stochasticFrame) {
        this.stochasticSample = (this.stochasticSample + 1) >>> 0;
      }
    }
    const currentRenderTarget = renderer.getRenderTarget();
    if (currentRenderTarget) {
      this.renderSize.set(
        currentRenderTarget.viewport.z,
        currentRenderTarget.viewport.w,
      );
    } else {
      renderer.getViewport(this.viewportSize);
      this.renderSize
        .set(this.viewportSize.z, this.viewportSize.w)
        .multiplyScalar(renderer.getPixelRatio());
    }
    const xrView = isXRCamera(camera, renderer);
    const updateCamera = xrView ? renderer.xr.getCamera() : camera;
    // Classic WebGL draws each eye separately; node backends select viewport
    // uniforms per eye in the shader. XR preparation uses the first eye's size.
    const viewport =
      camera.viewport ??
      (xrView ? getViews(updateCamera)[0].viewport : undefined);
    this.uniforms.viewportOrigin.value.set(viewport?.x ?? 0, viewport?.y ?? 0);
    if (viewport) this.renderSize.set(viewport.z, viewport.w);
    this.uniforms.renderSize.value.copy(this.renderSize);
    // Accumulator generation inside this draw would reset a classic WebGL
    // eye viewport and must not delay XR frames.
    const renderNested =
      this.backend.kind !== "webgpu" && this.preUpdate && !xrView && !viewport;
    // Trigger update after refreshing renderSize but before any uniforms that
    // depend on the active accumulator, avoiding both size and display latency.
    if (this.autoUpdate && isNewFrame) {
      // Native preparation only updates mappings and edit metadata. Its GPU
      // projection runs below, so it can prepare before XR draws as well.
      // Three has already selected this draw's material and render list.
      // Mode changes must finish outside the draw; onDirty then requests
      // a frame with the matching material, ordering and accumulator.
      const preUpdate =
        this.stochasticFrame === this._stochastic &&
        !this.pendingModifierMaterials &&
        (this.backend.kind === "webgpu" || renderNested);
      const updateRequest = {
        scene,
        camera: updateCamera,
        shrinkResources: false,
      };
      if (preUpdate) {
        this.runAutomaticUpdate(updateRequest, true);
      } else if (this.updateTimeoutId === -1) {
        this.updateTimeoutId = setTimeout(() => {
          this.updateTimeoutId = -1;
          this.runAutomaticUpdate(updateRequest);
        }, 0);
      }
    }
    const typedCamera = camera;
    this.uniforms.near.value = typedCamera.near;
    this.uniforms.far.value = typedCamera.far;
    const display = this.display;
    this.uniforms.renderOrigin.value.copy(display.viewOrigin);
    const geometry = this.geometry;
    geometry.setSplatCount(this.activeSplats);
    this.uniforms.splatCount.value = this.activeSplats;
    // Keep rig scale: Camera.matrixWorldInverse can strip it in Three.js.
    renderToViewMatrixTmp
      .copy(camera.matrixWorld)
      .invert()
      .multiply(renderTranslationTmp.makeTranslation(display.viewOrigin))
      .decompose(
        this.uniforms.renderToViewPos.value,
        this.uniforms.renderToViewQuat.value,
        renderToViewScaleTmp,
      );
    this.uniforms.renderToViewScale.value =
      (renderToViewScaleTmp.x +
        renderToViewScaleTmp.y +
        renderToViewScaleTmp.z) /
      3;
    this.uniforms.maxStdDev.value = this.maxStdDev;
    this.uniforms.minPixelRadius.value = this.minPixelRadius;
    // Negative thresholds hide nothing, like zero.
    const minAlpha = Math.max(0, this.minAlpha);
    this.uniforms.minAlpha.value = minAlpha;
    // A Gaussian's kernel where maxStdDev ends it. One still flat there cannot
    // fade; bound the slope instead.
    const edgeKernel = Math.exp(-0.5 * Math.fround(this.maxStdDev) ** 2);
    const edgeScale = 1 / Math.max(1 - edgeKernel, 0.001);
    this.uniforms.edgeFade.value.set(
      edgeKernel * edgeScale,
      minAlpha * edgeScale,
    );
    this.uniforms.preBlurAmount.value = this.preBlurAmount;
    this.uniforms.blurAmount.value = this.blurAmount;
    this.uniforms.clipXY.value = this.clipXY;
    this.uniforms.focalAdjustment.value = this.focalAdjustment;
    this.uniforms.stochastic.value = this.stochasticFrame;
    this.uniforms.stochasticSample.value = this.stochasticSample >>> 0;
    configureSplatOutput(
      renderer,
      currentRenderTarget,
      this.uniforms,
      this._encodeLinear,
    );
    if (this.backend.kind === "webgpu") {
      this.backend.projection.render(
        display,
        camera,
        geometry,
        this.sortRadial,
        this.fastSort,
      );
    } else {
      const splatTextures = display.getTextures();
      this.uniforms.splats.value = splatTextures[0];
      this.uniforms.splats2.value = splatTextures[1];
      this.uniforms.stochasticSeeds.value = display.getStochasticSeeds();
    }
    this.dirty = false;
    // Three selected the draw material before mesh frame callbacks ran.
    if (this.material !== material) this.setDirty();
  }
  clearSplats() {
    this.activeSplats = 0;
    this.display.numSplats = 0;
    this.display.mapping = [];
    this.syncDrawState();
    this.setDirty();
  }
  async update({ scene, camera, excludedObjects }) {
    // A frame already scheduled during teardown may still call update().
    if (this.disposed) return;
    assertSupportedCamera(camera, this.renderer);
    this.reportedRenderError = "";
    if (this.backend.kind === "webgpu") {
      await this.backend.projection.ready;
      if (this.backend.projection.error) throw this.backend.projection.error;
    }
    await this.updateInternal({
      scene,
      camera,
      shrinkResources: false,
      excludedObjects,
    });
  }
  /** Updates the scene and compacts work and edit storage while retaining compiled kernels. */
  async shrinkResources({ scene, camera }) {
    if (this.disposed) return;
    assertSupportedCamera(camera, this.renderer);
    this.reportedRenderError = "";
    await this.updateInternal({
      scene,
      camera,
      shrinkResources: true,
    });
    if (this.backend.kind === "webgpu") {
      // An update can replace the accumulator while startup slots compile.
      await this.backend.projection.shrinkResources(() => this.current);
    }
    if (this.disposed) return;
    this.setDirty();
  }
  updateInternal(request, insideDraw = false, automatic = false) {
    if (this.disposed) return Promise.resolve();
    this.setModifierScene(request.scene);
    if (this.backend.kind === "webgpu") {
      const { scene, shrinkResources } = request;
      // Three.js updates the scene's world matrices before it draws.
      if (!insideDraw && scene.matrixWorldAutoUpdate) scene.updateMatrixWorld();
      if (!request.camera.isArrayCamera)
        request.camera.updateWorldMatrix(true, false);
      const camera = this.getGenerationCamera(request.camera);
      if (this.ownsTimer) this.timer.update();
      const previousVersion = this.current.version;
      const viewChanged =
        !this.current.viewOrigin.equals(
          renderToViewScaleTmp.setFromMatrixPosition(camera.matrixWorld),
        ) ||
        !this.current.viewDirection.equals(
          renderToViewScaleTmp
            .setFromMatrixColumn(camera.matrixWorld, 2)
            .normalize()
            .negate(),
        );
      const { requiredMaxSplats } = this.current.prepareGenerate({
        renderer: this.renderer,
        scene,
        timer: this.timer,
        camera,
        layerCamera: request.camera,
        previous: this.current,
        frameCallbacks: this.frameCallbacks,
        shrinkResources,
        excludedObjects: request.excludedObjects,
      });
      // The accumulator only carries source mappings and the camera-relative
      // origin here. Projection, compaction and ordering happen on the GPU
      // immediately before each draw.
      this.display = this.current;
      this.activeSplats = this.current.numSplats;
      this.maxSplats = requiredMaxSplats;
      this.sortDirty = false;
      this.syncDrawState();
      if (
        shrinkResources ||
        viewChanged ||
        previousVersion !== this.current.version
      ) {
        this.setDirty();
      }
      return Promise.resolve();
    }
    const refreshDuringSort = this.sorting && !request.shrinkResources;
    if (refreshDuringSort) {
      this.updateWebGLFrame(request.scene, request.camera, this.frameCallbacks);
      this.display.updateMeshes({
        ...request,
        renderer: this.renderer,
        timer: this.timer,
        layerCamera: request.camera,
        frameCallbacks: this.frameCallbacks,
      });
      const changed = this.display.refreshMeshChanges(this.renderer);
      // A new mapping or mode can still become the display when the sort returns.
      if (this.current !== this.display)
        this.current.refreshMeshChanges(this.renderer);
      if (changed) this.setDirty();
      // Sort completion requests the next automatic frame. Explicit updates
      // still resolve after their requested mapping and ordering are ready.
      if (automatic) return Promise.resolve();
    }
    this.queuedUpdate = {
      ...request,
      frameCallbacks: this.frameCallbacks && !refreshDuringSort,
      shrinkResources:
        request.shrinkResources || !!this.queuedUpdate?.shrinkResources,
    };
    if (!this.updateRunning) {
      this.updateRunning = true;
      this.updatePromise = this.drainUpdates();
    }
    return this.updatePromise;
  }
  async drainUpdates() {
    try {
      while (this.queuedUpdate) {
        const request = this.queuedUpdate;
        this.queuedUpdate = null;
        await this.performUpdate(request);
      }
    } finally {
      this.queuedUpdate = null;
      this.updateRunning = false;
    }
  }
  updateWebGLFrame(scene, camera, frameCallbacks) {
    if (scene.matrixWorldAutoUpdate) scene.updateMatrixWorld();
    if (!camera.isArrayCamera) camera.updateWorldMatrix(true, false);
    if (this.ownsTimer && frameCallbacks) this.timer.update();
  }
  async performUpdate({
    scene,
    camera: updateCamera,
    frameCallbacks,
    shrinkResources,
    excludedObjects,
  }) {
    const next = this.takeAccumulator();
    const renderer = this.renderer;
    this.updateWebGLFrame(scene, updateCamera, frameCallbacks);
    // Read the mode when the update runs; queued requests may predate a switch.
    const stochastic = this._stochastic;
    const modeChanged = stochastic !== this.sortedStochastic;
    // One viewpoint generates and sorts: the camera, or the WebXR head.
    const camera = this.getGenerationCamera(updateCamera);
    const center = new THREE.Vector3().setFromMatrixPosition(
      camera.matrixWorld,
    );
    const direction = new THREE.Vector3()
      .setFromMatrixColumn(camera.matrixWorld, 2)
      .normalize()
      .negate();
    const moveTolerance =
      0.001 * getCameraWorldScale(getViews(updateCamera)[0]);
    const viewChanged =
      modeChanged ||
      (!stochastic &&
        (this.sortRadial !== this.sortedRadial ||
          this.fastSort !== this.sortedFastSort)) ||
      center.distanceTo(this.sortedCenter) > moveTolerance ||
      ((stochastic || !this.sortRadial) &&
        direction.dot(this.sortedDir) < 0.999);
    let preparation;
    try {
      preparation = next.prepareGenerate({
        renderer,
        scene,
        timer: this.timer,
        camera,
        layerCamera: updateCamera,
        previous: this.current,
        frameCallbacks,
        shrinkResources,
        excludedObjects,
      });
    } catch (error) {
      this.releaseAccumulator(next);
      throw error;
    }
    const { version, sortUpdated, requiredMaxSplats, generate } = preparation;
    const orderingNeedsShrink =
      shrinkResources &&
      this.backend.getOrderingCapacity(requiredMaxSplats) < this.maxSplats;
    const needsSeeds = stochastic || !!this.renderModifierStack?.useSeed;
    const doUpdate =
      needsSeeds !== !!this.current.target?.textures[2] ||
      shrinkResources ||
      modeChanged ||
      center.distanceTo(this.current.viewOrigin) > moveTolerance ||
      version !== this.current.version;
    const needsSort = orderingNeedsShrink || viewChanged || sortUpdated;
    if (!doUpdate) {
      if (sortUpdated) {
        // The textures already contain this pose from an in-flight mesh refresh.
        // Give the worker the new pose snapshot without regenerating those textures.
        const previousMapping = this.current.mapping;
        this.current.mapping = next.mapping;
        next.mapping = previousMapping;
      }
      this.releaseAccumulator(next);
      this.current.viewDirection.copy(direction);
    } else {
      const showMeshChanges =
        this.autoUpdate &&
        this.current === this.display &&
        !modeChanged &&
        preparation.compatibleMeshChanges;
      const showNext =
        this.display.mappingVersion === next.mappingVersion &&
        (!needsSort || showMeshChanges);
      try {
        generate(shrinkResources, stochastic, needsSeeds);
        // Keep each compatible mesh live even when a different batch needs a new order.
        if (!showNext && this.autoUpdate)
          this.display.refreshMeshChanges(renderer);
      } catch (error) {
        this.releaseAccumulator(next);
        throw error;
      }
      if (showNext) {
        this.releaseAccumulator(this.display);
        this.display = next;
      } else if (this.display !== this.current)
        this.releaseAccumulator(this.current);
      this.current = next;
    }
    this.sortStateDirty ||= sortUpdated;
    this.sortDirty ||= needsSort;
    this.syncDrawState();
    if (doUpdate) this.setDirty();
    await this.driveSort(
      orderingNeedsShrink,
      // Switch modes without waiting for the sort interval.
      shrinkResources || this.stochasticFrame !== this._stochastic,
      stochastic,
    );
    if (shrinkResources) {
      this.disposeOversizedAccumulators(this.current.maxSplats);
    }
  }
  /**
   * Viewpoint for generation, spherical harmonics, the render origin and
   * sorting: the camera, or for WebXR eyes their mean pose, the shared head.
   */
  getGenerationCamera(camera) {
    const views = getViews(camera);
    if (views.length < 2 || !isXRCamera(camera, this.renderer)) return views[0];
    const position = headPositionTmp;
    const target = headTargetTmp;
    getMeanViewPose(views, position, target);
    target.add(position);
    const head = this.headCamera;
    head.matrixAutoUpdate = false;
    head.matrix
      .lookAt(
        position,
        target,
        renderToViewScaleTmp.setFromMatrixColumn(views[0].matrixWorld, 1),
      )
      .setPosition(position);
    head.updateMatrixWorld(true);
    return head;
  }
  async driveSort(shrinkOrdering, forceSort, stochastic) {
    // WebGL updates await each sort before draining the next queued update.
    if (this.disposed || !this.sortDirty) return;
    const now = performance.now();
    const nextSortTime = this.lastSortTime
      ? this.lastSortTime + this.minSortIntervalMs
      : now;
    this.sorting = true;
    this.sortDirty = false;
    this.lastSortTime = performance.now();
    const current = this.current;
    const previousActiveSplats = this.activeSplats;
    try {
      const sortRadial = this.sortRadial;
      const fastSort = this.fastSort;
      if (shrinkOrdering && this.sortWorker) {
        // The replacement worker receives the buffers this one hands back.
        await this.sortCenterCache.close(this.sortWorker);
        if (this.disposed) return;
      }
      if (this.sortWorker?.disposed) {
        this.sortWorker = null;
        this.sortStateDirty = true;
      }
      this.sortWorker ??= new SplatWorker(() => this.sortCenterCache.dispose());
      const sortWorker = this.sortWorker;
      const { numSplats, maxSplats } = current;
      const orderingMaxSplats = this.backend.getOrderingCapacity(maxSplats);
      this.maxSplats = shrinkOrdering
        ? orderingMaxSplats
        : Math.max(this.maxSplats, orderingMaxSplats);
      if (this.orderingBuffer.length !== this.maxSplats) {
        this.orderingBuffer = new Uint32Array(this.maxSplats);
      }
      const cameraPosition = current.viewOrigin.toArray();
      const direction = current.viewDirection.toArray();
      if (this.sortStateDirty) {
        await this.sortCenterCache.upload(current.mapping, sortWorker);
        if (this.disposed) return;
        this.sortStateDirty = false;
      }
      const delay = nextSortTime - performance.now();
      if (!forceSort && delay > 0) {
        await new Promise((resolve) => setTimeout(resolve, delay));
        if (this.disposed) return;
      }
      this.lastSortTime = performance.now();
      // Every view, including both WebXR eyes, draws this one order.
      const { ordering, activeSplats } = await sortWorker.call(
        "sortCenters32",
        {
          numSplats,
          cameraPosition,
          direction,
          radial: sortRadial,
          fastSort,
          frontSort: stochastic,
          ordering: this.orderingBuffer,
        },
      );
      if (this.disposed) return;
      this.activeSplats = activeSplats;
      const previousOrdering = this.backend.cpuOrdering;
      this.backend.setCPUOrdering({
        ordering,
        activeSplats,
        requiredCapacity: this.maxSplats,
        shrink: shrinkOrdering,
      });
      // Keep the displayed texture's CPU source attached while transferring
      // the other buffer to the worker for the next sort.
      this.orderingBuffer =
        previousOrdering?.length === this.maxSplats
          ? previousOrdering
          : new Uint32Array(this.maxSplats);
      this.sortedCenter.fromArray(cameraPosition);
      this.sortedDir.fromArray(direction);
      this.sortedRadial = sortRadial;
      this.sortedFastSort = fastSort;
      this.sortedStochastic = stochastic;

      if (this.display !== current) {
        this.releaseAccumulator(this.display);
        this.display = current;
        this.syncDrawState();
      }
      this.setDirty();
    } catch (error) {
      if (this.disposed) return;
      this.sortDirty = true;
      if (current !== this.display && this.accumulators.length === 0) {
        // A candidate waiting on a new ordering cannot be displayed. Roll back
        // to the still-valid display accumulator and free the failed one.
        this.current = this.display;
        this.releaseAccumulator(current);
        this.activeSplats = previousActiveSplats;
        this.sortDirty = false;
        this.sortStateDirty = true;
      }
      throw error;
    } finally {
      this.sorting = false;
    }
  }
  /** Decode sRGB before blending; undefined follows the active blend space. */
  get encodeLinear() {
    return this._encodeLinear;
  }
  set encodeLinear(value) {
    if (value === this._encodeLinear) return;
    this._encodeLinear = value;
    this.setDirty();
  }
  get premultipliedAlpha() {
    return this._premultipliedAlpha;
  }
  set premultipliedAlpha(value) {
    const nextValue = Boolean(value);
    if (this._premultipliedAlpha !== nextValue) {
      this._premultipliedAlpha = nextValue;
      this.applyMaterialState(this.stochasticFrame);
    }
  }
  get transparent() {
    return this._transparent;
  }
  set transparent(value) {
    const nextValue = Boolean(value);
    if (this._transparent !== nextValue) {
      this._transparent = nextValue;
      this.applyMaterialState(this.stochasticFrame);
    }
  }
  get fastSort() {
    return this._fastSort;
  }
  set fastSort(value) {
    const nextValue = Boolean(value);
    if (nextValue === this._fastSort) return;
    this._fastSort = nextValue;
    // Stochastic orderings sort front to back and ignore it.
    if (!this._stochastic && this.backend.kind !== "webgpu") {
      this.sortDirty = true;
    }
    this.setDirty();
  }
  get stochastic() {
    return this._stochastic;
  }
  /**
   * Whether Splats currently draw stochastically. It follows `stochastic`
   * once an update for the new mode is displayed.
   */
  get stochasticActive() {
    return this.stochasticFrame;
  }
  set stochastic(value) {
    const nextValue = Boolean(value);
    if (nextValue === this._stochastic) return;
    this._stochastic = nextValue;
    if (this.display.numSplats === 0) this.syncDrawState();
    this.sortDirty = true;
    this.setDirty();
  }
  get depthTest() {
    return this._depthTest;
  }
  set depthTest(value) {
    this._depthTest = Boolean(value);
    this.applyMaterialState(this.stochasticFrame);
  }
  get depthWrite() {
    return this._depthWrite;
  }
  set depthWrite(value) {
    this._depthWrite = Boolean(value);
    this.applyMaterialState(this.stochasticFrame);
  }
}
function isOpaqueMaterial(material) {
  return (
    material.transparent === false &&
    material.blending === THREE.NormalBlending &&
    material.alphaToCoverage === false
  );
}
