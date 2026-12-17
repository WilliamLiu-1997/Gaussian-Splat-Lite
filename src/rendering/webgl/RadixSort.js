import * as THREE from "three";
import {
  emptySeedTexture,
  emptyUintTexture,
} from "../../data/textureLayout.js";
import { isWebGPURenderer } from "../rendererUtils.js";
import { withRenderTarget } from "../renderPasses.js";
import { getSplatTextureSize } from "../splatLayout.js";
import {
  ORDERING_TEXTURE_WIDTH,
  SPLATS_PER_ORDERING_ROW,
  emptyOrdering,
} from "../uniforms.js";
import { SortPass } from "./SortPass.js";
import gather from "./shaders/sortGather.glsl";
import histogram from "./shaders/sortHistogram.glsl";
import keys from "./shaders/sortKeys.glsl";
import layout from "./shaders/sortLayout.glsl";
import pack from "./shaders/sortPack.glsl";
import reduce from "./shaders/sortReduce.glsl";

const targetOptions = {
  depthBuffer: false,
  magFilter: THREE.NearestFilter,
  minFilter: THREE.NearestFilter,
  format: THREE.RGBAIntegerFormat,
  type: THREE.UnsignedIntType,
};

function target(name, options) {
  const output = new THREE.WebGLRenderTarget(1, 1, {
    ...targetOptions,
    ...options,
  });
  output.texture.name = `SplatRadix.${name}`;
  return output;
}

function pairTarget(name) {
  // tileIndex needs one column of 16 texels even for a zero-count warmup.
  const output = new THREE.WebGLArrayRenderTarget(16, 1, 1, {
    ...targetOptions,
    format: THREE.RGIntegerFormat,
  });
  output.texture.name = `SplatRadix.${name}`;
  return output;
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

function pass(renderer, name, kernel, inputs, masks) {
  const pass = new SortPass(renderer, `${layout}\n${kernel}`, inputs, masks);
  pass.mesh.material.name = `Splat sort / ${name}`;
  return pass;
}

/** Stable four-bit radix passes. The output rank selects its input through a
 * tree of per-digit counts without atomics. */
export class RadixSort {
  constructor(renderer, maxCapacity) {
    this.renderer = renderer;
    this.gl = renderer.getContext();
    this.capacity = 0;
    this.total = new Uint32Array(1);
    this.fallback = isWebGPURenderer(renderer);

    this.a = pairTarget("pairsA");
    this.b = pairTarget("pairsB");
    this.histogram = target("histogram", { count: 2 });
    this.histogram.textures[1].name = "SplatRadix.masks";
    this.ordering = target("ordering");
    this.leaves = target("leaves");
    this.ranges = target("ranges");
    this.levels = [];
    this.digits = target("digits");
    this.digits.setSize(5, 1);

    const pairs = this.a.texture;
    this.keys = pass(renderer, "Keys", keys, {
      rowBase: 0,
      depths: emptySeedTexture,
      width: this.a.width,
      count: 0,
      front: 0,
      radial: 0,
      compact: 0,
      flip: Number(this.fallback),
    });
    this.count = pass(
      renderer,
      "Histogram",
      histogram,
      { pairs, shift: 0, count: 0 },
      true,
    );
    this.reduce = pass(renderer, "Reduce", reduce, {
      children: this.histogram.texture,
      stride: 0,
      count: 0,
    });
    // Three's fallback restores the previous framebuffer when render() returns.
    this.reduce.mesh.onAfterRender = () => {
      if (this.compactPending && renderer.getRenderTarget() === this.digits)
        this.queueCount();
    };
    this.pack = pass(renderer, "Pack", pack, { pairs, count: 0 });

    const inputs = {
      rowBase: 0,
      pairs,
      // Gather also writes ranges during warmup, so it cannot sample that target.
      ranges: this.digits.texture,
      count: 0,
      outputCount: 0,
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
    this.gather = pass(renderer, "Gather", kernel, inputs);
    this.levelBindings = this.gather.bindings.slice(-depth);
  }

  warmupPasses() {
    this.renderer.initRenderTarget(this.digits);
    const passes = [
      [this.keys.mesh, this.a],
      [this.count.mesh, this.histogram],
      [this.reduce.mesh, this.leaves],
      [this.gather.mesh, this.b],
      [this.pack.mesh, this.ordering],
    ];
    if (this.fallback) passes.push([this.gather.mesh, this.ranges]);
    return passes;
  }

  reserve(count, limits) {
    const capacity =
      Math.ceil(count / SPLATS_PER_ORDERING_ROW) * SPLATS_PER_ORDERING_ROW;
    if (capacity === this.capacity) return;

    const { width, height, depth } = getSplatTextureSize(capacity, limits);
    // Keep all 64 strips of a band together within a layer.
    const rows = Math.ceil(height / 128) * 128;
    this.a.setSize(width, rows, depth);
    this.b.setSize(width, rows, depth);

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
      this.levels[i] ??= target(`level${i}`, { type });
      resizeRows(this.levels[i], Math.ceil(groups / 16) * 256);
      i++;
    }
    while (this.levels.length > i) {
      this.levels.pop().dispose();
      this.levelBindings[this.levels.length].value = emptyUintTexture;
    }

    this.numSplats = 0;
    this.capacity = capacity;
  }

  setViewport(target, height) {
    if (target.viewport.w === height) return;
    // Keep active bands at GL row zero. The fallback measures Y from the top.
    const y = this.fallback ? target.height - height : 0;
    target.viewport.set(0, y, target.width, height);
  }

  activeRows(target, count, band = 1) {
    this.setViewport(target, bandHeight(target.width, count, band));
  }

  setViewports(count) {
    this.numSplats = count;
    this.pairRows = bandHeight(this.a.width, count, 128);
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

  drawPairs(pass, target, slot, ...values) {
    const { height } = target;
    for (let layer = 0; layer * height < this.pairRows; layer++) {
      const rowBase = layer * height;
      this.setViewport(target, Math.min(height, this.pairRows - rowBase));
      pass.draw(target, [rowBase, ...values], slot, layer);
    }
  }

  sort(depths, count, stochastic, fastSort, radial, compact) {
    this.drawCount = count;
    this.compactPending = compact;
    if (this.numSplats !== count) this.setViewports(count);
    this.shift = stochastic ? 16 : fastSort ? 8 : 0;
    this.batchSize = stochastic ? 2 : fastSort ? 3 : 4;

    const { renderer, a } = this;
    withRenderTarget(renderer, () => {
      this.drawPairs(
        this.keys,
        a,
        0,
        depths,
        a.width,
        count,
        Number(stochastic),
        Number(radial),
        Number(compact),
      );
      if (compact) this.histogramDigit(a.texture, 32, count);
    });
    return null;
  }

  withCountBuffer(run) {
    const { gl } = this;
    const pack = gl.PIXEL_PACK_BUFFER;
    const buffer = this.countBuffer ?? gl.createBuffer();
    if (!buffer) throw new Error("Could not allocate sort readback buffer");

    const previous = gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING);
    gl.bindBuffer(pack, buffer);
    try {
      if (!this.countBuffer) {
        gl.bufferData(pack, 16, gl.STREAM_READ);
        this.countBuffer = buffer;
      }
      run(gl, pack);
    } finally {
      gl.bindBuffer(pack, previous);
    }
  }

  // Queue one RGBA32UI pixel now and consume its first uint in the next batch.
  queueCount() {
    this.withCountBuffer((gl) => {
      gl.readPixels(0, 0, 1, 1, gl.RGBA_INTEGER, gl.UNSIGNED_INT, 0);
    });
    this.gl.flush();
  }

  compact() {
    this.withCountBuffer((gl, pack) =>
      gl.getBufferSubData(pack, 0, this.total),
    );
    const active = this.total[0];
    if (active > this.numSplats) throw new Error("Invalid WebGL sort count");

    this.drawCount = active;
    if (!active) return;

    const rows = bandHeight(this.a.width, active, 128);
    if (rows * this.a.width < this.numSplats * 0.9) {
      this.pairRows = rows;
      this.gatherDigit(this.a.texture, this.b, this.numSplats, active);
      [this.a, this.b] = [this.b, this.a];
      this.setViewports(active);
    }
  }

  advance() {
    const { renderer } = this;
    return withRenderTarget(renderer, () => {
      if (this.compactPending) {
        this.compactPending = false;
        this.compact();
      }
      if (!this.drawCount) return emptyOrdering;
      const { a, b, numSplats: count } = this;
      const end = Math.min(this.shift + this.batchSize * 4, 32);
      for (; this.shift < end; this.shift += 4) {
        if (this.shift & 4) this.sortDigit(b.texture, a, this.shift, count);
        else this.sortDigit(a.texture, b, this.shift, count);
      }

      // Full sorts the low 16 bits together, then splits the high bits like stochastic.
      if (this.shift === 16) this.batchSize = 2;
      if (this.shift < 32) return null;

      // Keep the previous order drawable until the last batch, even on resize.
      this.ordering.setSize(
        ORDERING_TEXTURE_WIDTH,
        this.capacity / SPLATS_PER_ORDERING_ROW,
      );
      this.activeRows(this.ordering, this.drawCount / 4);
      this.pack.draw(this.ordering, [a.texture, count]);
      return this.ordering.texture;
    });
  }

  sortDigit(pairs, target, shift, count) {
    this.histogramDigit(pairs, shift, count);
    this.gatherDigit(pairs, target, count, count);
  }

  histogramDigit(pairs, shift, count) {
    const { histogram, leaves, levels, digits } = this;
    this.count.draw(histogram, [pairs, shift, count], shift / 4);

    // Slot zero owns the readback callback. Other fallback slots use clones.
    let groups = Math.ceil(count / 32);
    this.reduce.draw(leaves, [histogram.texture, 0, groups], 1);
    let children = leaves;
    for (let i = 0; i < this.levelCount; i++) {
      const parent = levels[i];
      groups = Math.ceil(groups / 4);
      const stride = children === leaves ? 4 : 16;
      this.reduce.draw(parent, [children.texture, stride, groups], i + 2);
      children = parent;
    }
    this.reduce.draw(digits, [children.texture, 1, 16]);
  }

  gatherDigit(pairs, target, count, outputCount) {
    const { ranges, digits } = this;
    // Three already separates the RGBA ranges and RG pairs by target format.
    const slot = Number(target === this.b);
    this.gather.draw(
      ranges,
      [0, pairs, digits.texture, count, outputCount, 1],
      slot,
    );
    this.drawPairs(
      this.gather,
      target,
      slot,
      pairs,
      ranges.texture,
      count,
      outputCount,
      0,
    );
  }

  dispose() {
    if (this.countBuffer) this.gl.deleteBuffer(this.countBuffer);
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
