import * as THREE from "three";
import { SplatWorker } from "../runtime/SplatWorker.js";
import { SortCenterCache } from "./SortCenterCache.js";
import { SplatAccumulator } from "./SplatAccumulator.js";

const renderToViewScaleTmp = new THREE.Vector3();
// Average (uniform) world scale of a camera, read without updating it.
function getCameraWorldScale(camera) {
  const scale = renderToViewScaleTmp.setFromMatrixScale(camera.matrixWorld);
  return (scale.x + scale.y + scale.z) / 3;
}

/** Both WebGL backends keep drawing the last valid order during a worker sort. */
export class CpuSortPipeline {
  constructor(owner) {
    this.owner = owner;
    this.orderingBuffer = new Uint32Array(0);
    this.sortCenterCache = new SortCenterCache();
    this.centersDirty = true;
    this.updatePromise = null;
    this.queuedUpdate = null;
  }

  dispose() {
    const { owner } = this;
    this.queuedUpdate = null;
    // The sources outlive this renderer: its sort worker hands their buffers back.
    if (owner.sortWorker) void this.sortCenterCache.close(owner.sortWorker);
    owner.sortWorker = null;
    this.orderingBuffer = new Uint32Array(0);
  }

  takeAccumulator() {
    const { owner } = this;
    return (
      owner.accumulators.pop() ?? new SplatAccumulator(owner.modifierPrograms)
    );
  }
  releaseAccumulator(accumulator) {
    const { owner } = this;
    owner.accumulators.push(accumulator);
  }
  disposeOversizedAccumulators(maxSplats) {
    const { owner } = this;
    for (const accumulator of owner.accumulators) {
      if (accumulator.maxSplats > maxSplats) accumulator.dispose();
    }
  }

  update(frame, automatic) {
    const { owner } = this;
    if (owner.sorting && !frame.shrinkResources) {
      owner.updateFrame(frame);
      owner.display.updateMeshes(frame);
      const changed = owner.display.refreshMeshChanges(frame.renderer);
      // A new mapping or mode can still become the display when the sort returns.
      if (owner.current !== owner.display)
        owner.current.refreshMeshChanges(frame.renderer);
      if (changed) owner.setDirty();
      // Explicit updates still wait for their mapping and ordering.
      if (automatic) return Promise.resolve();
      frame.frameCallbacks = false;
    }

    // A queued frame cannot reuse Three's world matrices for this draw.
    if (this.updatePromise) frame.insideDraw = false;
    if (this.queuedUpdate?.shrinkResources) frame.shrinkResources = true;
    this.queuedUpdate = frame;
    if (this.updatePromise) return this.updatePromise;

    // Publish the promise before synchronous frame callbacks can queue another update.
    let complete;
    this.updatePromise = new Promise((resolve) => {
      complete = resolve;
    });
    complete(this.drainUpdates());
    return this.updatePromise;
  }
  async drainUpdates() {
    try {
      while (this.queuedUpdate) {
        const frame = this.queuedUpdate;
        this.queuedUpdate = null;
        await this.performUpdate(frame);
      }
    } finally {
      this.queuedUpdate = null;
      this.updatePromise = null;
    }
  }

  async performUpdate(frame) {
    const { owner } = this;
    const views = owner.prepareFrame(frame);
    const { renderer, camera, shrinkResources } = frame;

    // Read the mode when the update runs; queued requests may predate a switch.
    const { stochastic, sortRadial, fastSort } = owner;
    const modeChanged = stochastic !== this.sortedStochastic;
    const moveTolerance = 0.001 * getCameraWorldScale(views[0] ?? camera);

    const next = this.takeAccumulator();
    let preparation;
    try {
      preparation = next.prepareGenerate(frame);
    } catch (error) {
      this.releaseAccumulator(next);
      throw error;
    }

    const { viewOrigin: center, viewDirection: direction } = next;
    const { version, sortUpdated, requiredMaxSplats, generate } = preparation;
    const viewChanged =
      modeChanged ||
      (!stochastic &&
        (sortRadial !== this.sortedRadial ||
          fastSort !== this.sortedFastSort)) ||
      center.distanceTo(owner.sortedCenter) > moveTolerance ||
      ((stochastic || !sortRadial) && direction.dot(owner.sortedDir) < 0.999);
    const orderingNeedsShrink =
      shrinkResources &&
      owner.backend.getOrderingCapacity(requiredMaxSplats) < owner.maxSplats;
    const doUpdate =
      stochastic !== owner.current.hasStochasticSeeds ||
      shrinkResources ||
      modeChanged ||
      center.distanceTo(owner.current.viewOrigin) > moveTolerance ||
      version !== owner.current.version;
    const needsSort = orderingNeedsShrink || viewChanged || sortUpdated;
    if (!doUpdate) {
      if (sortUpdated) {
        // The textures already contain this pose from an in-flight mesh refresh.
        // Give the worker the new pose snapshot without regenerating those textures.
        const previousMapping = owner.current.mapping;
        owner.current.mapping = next.mapping;
        next.mapping = previousMapping;
      }
      owner.current.viewDirection.copy(direction);
      this.releaseAccumulator(next);
    } else {
      const showMeshChanges =
        owner.autoUpdate &&
        owner.current === owner.display &&
        !modeChanged &&
        preparation.compatibleMeshChanges;
      const showNext =
        owner.display.mappingVersion === next.mappingVersion &&
        (!needsSort || showMeshChanges);
      try {
        generate(shrinkResources, stochastic);
        // Keep each compatible mesh live even when a different batch needs a new order.
        if (!showNext && owner.autoUpdate)
          owner.display.refreshMeshChanges(renderer);
      } catch (error) {
        this.releaseAccumulator(next);
        throw error;
      }
      if (showNext) {
        this.releaseAccumulator(owner.display);
        owner.display = next;
      } else if (owner.display !== owner.current)
        this.releaseAccumulator(owner.current);
      owner.current = next;
    }
    this.centersDirty ||= sortUpdated;
    owner.sortDirty ||= needsSort;
    owner.syncDrawState();
    if (doUpdate) owner.setDirty();
    await this.driveSort(
      orderingNeedsShrink,
      // Switch modes without waiting for the sort interval.
      shrinkResources || owner.stochasticActive !== owner.stochastic,
      stochastic,
    );
    if (shrinkResources) {
      this.disposeOversizedAccumulators(owner.current.maxSplats);
    }
  }
  async driveSort(shrinkOrdering, forceSort, stochastic) {
    const { owner } = this;
    // WebGL updates await each sort before draining the next queued update.
    if (owner.disposed || !owner.sortDirty) return;
    const now = performance.now();
    const nextSortTime = owner.lastSortTime
      ? owner.lastSortTime + owner.minSortIntervalMs
      : now;
    owner.sorting = true;
    owner.sortDirty = false;
    owner.lastSortTime = performance.now();
    const current = owner.current;
    const previousActiveSplats = owner.activeSplats;
    try {
      const sortRadial = owner.sortRadial;
      const fastSort = owner.fastSort;
      if (shrinkOrdering && owner.sortWorker) {
        // The replacement worker receives the buffers this one hands back.
        await this.sortCenterCache.close(owner.sortWorker);
        if (owner.disposed) return;
      }
      if (owner.sortWorker?.disposed) {
        owner.sortWorker = null;
        this.centersDirty = true;
      }
      owner.sortWorker ??= new SplatWorker(() =>
        this.sortCenterCache.dispose(),
      );
      const sortWorker = owner.sortWorker;
      const { numSplats, maxSplats } = current;
      const orderingMaxSplats = owner.backend.getOrderingCapacity(maxSplats);
      owner.maxSplats = shrinkOrdering
        ? orderingMaxSplats
        : Math.max(owner.maxSplats, orderingMaxSplats);
      if (this.orderingBuffer.length !== owner.maxSplats) {
        this.orderingBuffer = new Uint32Array(owner.maxSplats);
      }
      const cameraPosition = current.viewOrigin.toArray();
      const direction = current.viewDirection.toArray();
      if (this.centersDirty) {
        await this.sortCenterCache.upload(current.mapping, sortWorker);
        if (owner.disposed) return;
        this.centersDirty = false;
      }
      const delay = nextSortTime - performance.now();
      if (!forceSort && delay > 0) {
        await new Promise((resolve) => setTimeout(resolve, delay));
        if (owner.disposed) return;
      }
      owner.lastSortTime = performance.now();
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
      if (owner.disposed) return;
      owner.activeSplats = activeSplats;
      const previousOrdering = owner.backend.cpuOrdering;
      owner.backend.setCPUOrdering({
        ordering,
        activeSplats,
        requiredCapacity: owner.maxSplats,
        shrink: shrinkOrdering,
      });
      // Keep the displayed texture's CPU source attached while transferring
      // the other buffer to the worker for the next sort.
      this.orderingBuffer =
        previousOrdering?.length === owner.maxSplats
          ? previousOrdering
          : new Uint32Array(owner.maxSplats);
      owner.sortedCenter.fromArray(cameraPosition);
      owner.sortedDir.fromArray(direction);
      this.sortedRadial = sortRadial;
      this.sortedFastSort = fastSort;
      this.sortedStochastic = stochastic;

      if (owner.display !== current) {
        this.releaseAccumulator(owner.display);
        owner.display = current;
        owner.syncDrawState();
      }
      owner.setDirty();
    } catch (error) {
      if (owner.disposed) return;
      owner.sortDirty = true;
      if (current !== owner.display && owner.accumulators.length === 0) {
        // A candidate waiting on a new ordering cannot be displayed. Roll back
        // to the still-valid display accumulator and free the failed one.
        owner.current = owner.display;
        this.releaseAccumulator(current);
        owner.activeSplats = previousActiveSplats;
        owner.sortDirty = false;
        this.centersDirty = true;
      }
      throw error;
    } finally {
      owner.sorting = false;
    }
  }
}
