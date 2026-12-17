import * as THREE from "three";
import { compileMaterials } from "../compileModifierMaterials.js";
import { SplatAccumulator } from "../SplatAccumulator.js";
import { getSplatCapacity } from "../splatLayout.js";
import { SPLATS_PER_ORDERING_ROW, emptyOrdering } from "../uniforms.js";
import { RadixSort } from "./RadixSort.js";

function canCompact(camera) {
  return camera.isPerspectiveCamera === true && !camera.isArrayCamera;
}

/** Keep drawing the last complete ordering while a new one is built. */
export class WebGLSortPipeline {
  constructor(owner) {
    this.owner = owner;
    const gl = owner.renderer.getContext();
    const side = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    // Only the packed ordering still needs one 2D texture.
    this.maxCapacity = side * SPLATS_PER_ORDERING_ROW;
    this.limits = {
      maxTextureDimension2D: THREE.MathUtils.floorPowerOfTwo(side),
      maxTextureArrayLayers: gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS),
    };
    this.spare = new SplatAccumulator(owner.modifierPrograms, this.limits);
    this.sorter = null;
    this.resume = null;
    this.waitingForDraw = false;
    this.channel = new MessageChannel();
    this.channel.port1.onmessage = () => this.resume();
    this.queuedUpdate = null;

    // Three skips draws with a pending pipeline. Queue updates until it is ready.
    this.updatePromise = this.warmup()
      .catch((error) => {
        if (!owner.disposed) owner.reportRenderError(error);
      })
      .then(() => this.drainUpdates());
  }

  async warmup() {
    const { owner } = this;
    const { renderer, picker, modifierPrograms } = owner;
    const { base } = modifierPrograms;
    const sorter = new RadixSort(renderer, this.maxCapacity);
    try {
      await base.compileOnce(() =>
        compileMaterials(
          renderer,
          base,
          sorter.warmupPasses(),
          picker.warmupPasses(),
        ),
      );
    } finally {
      if (owner.disposed) sorter.dispose();
      else this.sorter = sorter;
    }
  }

  dispose() {
    this.owner.sorting = false;
    this.queuedUpdate = null;
    this.resume?.();
    this.channel.port1.close();
    this.channel.port2.close();
    this.spare.dispose();
    this.sorter?.dispose();
    this.sorter = null;
  }

  showSpare() {
    const previous = this.owner.display;
    this.owner.display = this.spare;
    this.spare = previous;
  }

  update(frame, automatic) {
    const { owner } = this;
    if (owner.sorting && !frame.shrinkResources) {
      owner.updateFrame(frame);
      const shownMeshes = owner.display.updateMeshes(frame);
      if (owner.display.refreshMeshChanges(frame.renderer, shownMeshes))
        owner.setDirty();
      // A new mapping or mode can still become the display when the sort returns.
      if (owner.current !== owner.display)
        owner.current.refreshMeshChanges(frame.renderer, shownMeshes);
      if (automatic) {
        if (this.waitingForDraw) this.resume(frame, shownMeshes);
        return Promise.resolve();
      }
      // A waiting update still needs its own mapping and ordering.
      frame.frameCallbacks = false;
    }

    if (this.queuedUpdate?.shrinkResources) frame.shrinkResources = true;
    // A coalesced waiting update still promises a completed ordering.
    frame.automatic = automatic && this.queuedUpdate?.automatic !== false;
    this.queuedUpdate = frame;
    if (this.updatePromise) {
      // A queued frame cannot reuse Three's world matrices for this draw.
      frame.insideDraw = false;
      if (this.waitingForDraw) this.resume();
      return this.updatePromise;
    }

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
    owner.prepareFrame(frame);
    const { renderer, shrinkResources } = frame;
    const drawWhileSorting = frame.automatic || owner.autoUpdate;

    // Read the mode when the update runs; queued requests may predate a switch.
    const { stochastic, fastSort } = owner;
    const sortRadial = !stochastic && owner.sortRadial;
    const compact = canCompact(frame.layerCamera);
    const modeChanged =
      stochastic !== this.sortedStochastic ||
      sortRadial !== this.sortedRadial ||
      (!stochastic && fastSort !== this.sortedFastSort);

    const next = this.spare;
    const preparation = next.prepareGenerate(frame);
    const canReuseOrder =
      preparation.canReuseOrder && !modeChanged && !shrinkResources;

    const needsSort =
      !canReuseOrder ||
      preparation.sortUpdated ||
      compact !== this.sortedCompact ||
      !next.viewOrigin.equals(owner.sortedCenter) ||
      !next.viewDirection.equals(owner.sortedDir);

    const needsGenerate =
      needsSort || owner.sortDirty || next.version !== owner.current.version;
    if (needsGenerate) {
      if (next.numSplats > this.maxCapacity)
        throw new RangeError("WebGL sorting exceeds the texture size limit");
      const capacity = getSplatCapacity(
        next.numSplats,
        owner.maxSplats,
        this.maxCapacity,
        shrinkResources,
      );

      const throttled =
        !drawWhileSorting && needsSort && owner.minSortIntervalMs > 0;
      const reuse = canReuseOrder && !throttled ? owner.display : null;
      if (reuse) next.swapStorage(reuse);
      try {
        next.generateAll(frame, stochastic, sortRadial, capacity, reuse);
      } catch (error) {
        if (reuse) next.swapStorage(reuse);
        throw error;
      }
      owner.maxSplats = capacity;
      if (reuse) this.showSpare();
      else if (drawWhileSorting) owner.display.refreshMeshChanges(renderer);
      owner.current = next;
    }
    owner.sortDirty ||= needsSort;
    owner.syncDrawState();
    if (needsGenerate && (drawWhileSorting || !owner.sortDirty))
      owner.setDirty();
    await this.driveSort(frame, stochastic, sortRadial, fastSort, compact);
    if (shrinkResources && !owner.disposed) this.spare.dispose();
  }
  async driveSort(frame, stochastic, sortRadial, fastSort, compact) {
    const { shrinkResources: shrink, automatic } = frame;
    const { owner } = this;
    if (owner.disposed || !owner.sortDirty) return;
    const now = performance.now();
    const nextSortTime = owner.lastSortTime
      ? owner.lastSortTime + owner.minSortIntervalMs
      : now;
    owner.sorting = true;
    owner.sortDirty = false;
    const current = owner.current;
    try {
      const forceSort = shrink || owner.stochasticActive !== stochastic;
      const delay = nextSortTime - performance.now();
      if (!forceSort && delay > 0) {
        await new Promise((resolve) => setTimeout(resolve, delay));
        if (owner.disposed) return;
      }
      owner.lastSortTime = performance.now();
      if (current.numSplats) {
        this.sorter ??= new RadixSort(owner.renderer, this.maxCapacity);
        this.sorter.reserve(owner.maxSplats, this.limits);
      } else if (shrink) {
        this.sorter?.dispose();
        this.sorter = null;
        owner.uniforms.ordering.value = emptyOrdering;
      }

      const submit = async (first, batchFrame, shownMeshes) => {
        // Three already selected the material for this draw.
        const deferred =
          batchFrame?.insideDraw && owner.stochasticActive !== stochastic;
        if (deferred) await Promise.resolve();
        if (owner.disposed) return;
        // A waiting view can replace an unfinished order without displaying it.
        if (
          automatic &&
          this.queuedUpdate &&
          !current.matchesView(
            owner.getGenerationCamera(this.queuedUpdate.layerCamera),
          )
        ) {
          owner.current = owner.display;
          owner.sortDirty = true;
          owner.sorting = false;
          return false;
        }

        if (current.numSplats) {
          let texture = first
            ? this.sorter.sort(
                current.sortDepth,
                current.numSplats,
                stochastic,
                fastSort,
                sortRadial,
                compact,
              )
            : this.sorter.advance();
          // A waiting update finishes all remaining digits in the same frame.
          while (!texture) {
            if (automatic && !this.queuedUpdate) return this.nextBatch(submit);
            texture = this.sorter.advance();
          }
          owner.uniforms.ordering.value = texture;
        }

        owner.activeSplats = current.numSplats ? this.sorter.drawCount : 0;
        owner.sortedCenter.copy(current.viewOrigin);
        owner.sortedDir.copy(current.viewDirection);
        this.sortedRadial = sortRadial;
        this.sortedFastSort = fastSort;
        this.sortedStochastic = stochastic;
        this.sortedCompact = compact;

        if (owner.display !== current) {
          this.showSpare();
          owner.syncDrawState();
        }
        owner.sorting = false;

        if (!shownMeshes || deferred) return true;
        // Notify a manual caller before its draw clears dirty. Only newer
        // inputs need a follow-up after the draw consumes this order.
        if (!batchFrame.insideDraw) owner.setDirty();
        return (
          owner.sortDirty ||
          (!stochastic && owner.sortRadial !== sortRadial) ||
          canCompact(batchFrame.layerCamera) !== compact ||
          !current.matchesView(
            owner.getGenerationCamera(batchFrame.layerCamera),
          ) ||
          !current.matchesSort(shownMeshes)
        );
      };
      const redraw = await submit(true, frame);
      if (redraw && !owner.disposed) owner.setDirty();
    } catch (error) {
      if (owner.disposed) return;
      owner.sorting = false;
      owner.sortDirty = current === owner.display;
      owner.current = owner.display;
      throw error;
    }
  }

  async nextBatch(submit) {
    const { owner } = this;
    const next = new Promise((resolve) => {
      this.resume = (frame, shownMeshes) => {
        this.waitingForDraw = false;
        this.resume = null;
        resolve(submit(false, frame, shownMeshes));
      };
    });
    this.waitingForDraw = owner.activeSplats > 0;
    if (this.waitingForDraw) {
      // prepareDraw clears dirty after submitting the draw.
      await Promise.resolve();
      if (!owner.disposed) owner.setDirty();
    } else {
      // The first automatic order must progress without another draw.
      // WebGL preserves submission order across tasks without a GPU fence.
      this.channel.port2.postMessage(null);
    }
    return next;
  }
}
