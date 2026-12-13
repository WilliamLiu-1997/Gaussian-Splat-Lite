import * as THREE from "three";
import {
  emptySeedTexture,
  emptyUintTexture,
} from "../../data/textureLayout.js";
import { isWebGPURenderer } from "../rendererUtils.js";
import {
  ORDERING_TEXTURE_WIDTH,
  SPLATS_PER_ORDERING_ROW,
} from "../uniforms.js";
import { SortPass } from "./SortPass.js";
import gather from "./shaders/sortGather.glsl";
import histogram from "./shaders/sortHistogram.glsl";
import keys from "./shaders/sortKeys.glsl";
import layout from "./shaders/sortLayout.glsl";
import pack from "./shaders/sortPack.glsl";
import reduce from "./shaders/sortReduce.glsl";
import { withWebGLTarget } from "./textureUtils.js";

function target(options) {
  return new THREE.WebGLRenderTarget(1, 1, {
    depthBuffer: false,
    magFilter: THREE.NearestFilter,
    minFilter: THREE.NearestFilter,
    format: THREE.RGBAIntegerFormat,
    type: THREE.UnsignedIntType,
    ...options,
  });
}

function bandHeight(width, count, band) {
  return Math.ceil(count / (width * band)) * band;
}

function resizeRows(target, count, band = 1) {
  target.setSize(Math.min(4096, count / band), bandHeight(4096, count, band));
}

function treeDepth(count) {
  // Gather always reads the two levels below each 2048-key subtree.
  return Math.max(2, Math.ceil(Math.log2(count / 128) / 2));
}

function pass(renderer, kernel, inputs, masks) {
  return new SortPass(renderer, `${layout}\n${kernel}`, inputs, masks);
}

/** Stable four-bit radix passes. The output rank selects its input through a
 * tree of per-digit counts, so no atomics or CPU readback are needed. */
export class RadixSort {
  constructor(renderer, maxCapacity) {
    this.renderer = renderer;
    this.capacity = 0;
    this.fallback = isWebGPURenderer(renderer);

    this.a = target({ format: THREE.RGIntegerFormat });
    this.b = target({ format: THREE.RGIntegerFormat });
    this.histogram = target({ count: 2 });
    this.ordering = target();
    this.leaves = target();
    this.ranges = target();
    this.levels = [];
    this.digits = target();
    this.digits.setSize(5, 1);

    const pairs = this.a.texture;
    this.keys = pass(renderer, keys, {
      depths: emptySeedTexture,
      width: 0,
      count: 0,
      front: 0,
      flip: Number(this.fallback),
    });
    this.count = pass(renderer, histogram, { pairs, shift: 0, count: 0 }, true);
    this.reduce = pass(renderer, reduce, {
      children: this.histogram.texture,
      stride: 0,
      count: 0,
    });
    this.pack = pass(renderer, pack, { pairs, count: 0 });

    const inputs = {
      pairs,
      ranges: this.ranges.texture,
      count: 0,
      buildRanges: 0,
      masks: this.histogram.textures[1],
      leaves: this.leaves.texture,
      digits: this.digits.texture,
    };
    // Keep one program across LOD changes. GLSL ES requires constant sampler references.
    const depth = treeDepth(maxCapacity);
    const names = Array.from({ length: depth }, (_, i) => {
      const name = `level${i}`;
      inputs[name] = emptyUintTexture;
      return name;
    });
    const kernel = gather
      .replace(
        "LEVEL_TEXTURES",
        names.map((name) => `usampler2D ${name}`).join(", "),
      )
      .replace(
        "DESCEND_LEVELS",
        names
          .slice(2)
          .map(
            (name, i) =>
              `if (count > ${2048 * 4 ** i}u) group = descend(${name}, group, digit, rank);`,
          )
          .reverse()
          .join("\n        "),
      );
    this.gather = pass(renderer, kernel, inputs);
    this.levelBindings = this.gather.bindings.slice(-depth);
  }

  reserve(count) {
    const capacity =
      Math.ceil(count / SPLATS_PER_ORDERING_ROW) * SPLATS_PER_ORDERING_ROW;
    if (capacity === this.capacity) return;

    const width = THREE.MathUtils.ceilPowerOfTwo(Math.sqrt(capacity));
    // Each band contains 16 interleaved rows of 4x8 tiles.
    const height = bandHeight(width, capacity, 128);

    this.a.setSize(width, height);
    this.b.setSize(width, height);

    // Each 8x8 tile holds 64 consecutive 32-key masks.
    resizeRows(this.histogram, capacity / 32, 8);
    let groups = capacity / 128;
    resizeRows(this.leaves, groups * 4);
    resizeRows(this.ranges, groups + 1);

    let i = 0;
    while (groups > 1) {
      groups = Math.ceil(groups / 4);
      // The first four levels count at most 32768 keys per group.
      // Three's fallback infers a float sampler for UnsignedShortType.
      const type =
        !this.fallback && i < 4
          ? THREE.UnsignedShortType
          : THREE.UnsignedIntType;
      this.levels[i] ??= target({ type });
      resizeRows(this.levels[i], Math.ceil(groups / 16) * 256);
      i++;
    }
    while (this.levels.length > i) {
      this.levels.pop().dispose();
      this.levelBindings[this.levels.length].value = emptyUintTexture;
    }

    this.numSplats = 0;
    this.yieldAfterKeys = capacity > this.capacity;
    this.capacity = capacity;
  }

  activeRows(target, count, band = 1) {
    // Keep active bands at GL row zero. The fallback measures Y from the top.
    const height = bandHeight(target.width, count, band);
    const y = this.fallback ? target.height - height : 0;
    target.viewport.set(0, y, target.width, height);
  }

  setViewports(count) {
    this.numSplats = count;
    this.activeRows(this.a, count, 128);
    this.b.viewport.copy(this.a.viewport);
    this.activeRows(this.histogram, count / 32, 8);
    let groups = Math.ceil(count / 128);
    this.activeRows(this.leaves, groups * 4);
    this.activeRows(this.ranges, groups + 1);

    this.levelCount = treeDepth(count);
    for (let i = 0; i < this.levels.length; i++) {
      const level = this.levels[i];
      this.levelBindings[i].value =
        i < this.levelCount ? level.texture : emptyUintTexture;
      groups = Math.ceil(groups / 4);
      this.activeRows(level, groups * 16);
    }
  }

  sort(depths, count, stochastic, fastSort) {
    if (this.numSplats !== count) this.setViewports(count);
    this.shift = stochastic ? 16 : fastSort ? 8 : 0;
    return this.advance(depths, stochastic);
  }

  advance(depths, stochastic) {
    const { renderer, a, b, numSplats: count } = this;
    return withWebGLTarget(renderer, () => {
      // Snapshot the keys once. The accumulator can keep animating during the sort.
      if (depths) {
        this.keys.draw(renderer, a, depths, a.width, count, Number(stochastic));
        // On growth, allocate the remaining sort targets in the next batch.
        if (this.yieldAfterKeys) {
          this.yieldAfterKeys = false;
          return null;
        }
      }

      this.sortDigit(a.texture, b, this.shift, count);
      this.sortDigit(b.texture, a, this.shift + 4, count);
      this.shift += 8;
      if (this.shift < 32) return null;

      // Keep the previous order drawable until the last batch, even on resize.
      this.ordering.setSize(
        ORDERING_TEXTURE_WIDTH,
        this.capacity / SPLATS_PER_ORDERING_ROW,
      );
      this.activeRows(this.ordering, count / 4);
      this.pack.draw(renderer, this.ordering, a.texture, count);
      return this.ordering.texture;
    });
  }

  sortDigit(pairs, target, shift, count) {
    const { renderer, histogram, leaves, levels, digits, ranges } = this;
    this.count.draw(renderer, histogram, pairs, shift, count);
    let groups = Math.ceil(count / 32);
    this.reduce.draw(renderer, leaves, histogram.texture, 0, groups);
    let children = leaves;
    for (let i = 0; i < this.levelCount; i++) {
      const parent = levels[i];
      groups = Math.ceil(groups / 4);
      const stride = children === leaves ? 4 : 16;
      this.reduce.draw(renderer, parent, children.texture, stride, groups);
      children = parent;
    }
    this.reduce.draw(renderer, digits, children.texture, 1, 16);

    this.gather.draw(renderer, ranges, pairs, digits.texture, count, 1);
    this.gather.draw(renderer, target, pairs, ranges.texture, count, 0);
  }

  dispose() {
    for (const resource of [
      this.a,
      this.b,
      this.ordering,
      this.histogram,
      this.leaves,
      this.ranges,
      ...this.levels,
      this.digits,
      this.keys,
      this.count,
      this.reduce,
      this.gather,
      this.pack,
    ])
      resource.dispose();
  }
}
