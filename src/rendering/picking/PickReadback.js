import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { QuadMesh, StorageBufferAttribute } from "three/webgpu";
import { readPixels } from "../../capture/pixels.js";
import { isWebGPURenderer, usesNativeWebGPU } from "../rendererUtils.js";
import { PICK_WORDS, attributeMaterial } from "./PickAttributes.js";
import { preparePickMaterial } from "./PickSource.js";

// Pack the two attachments and any requested attributes into one row per hit.
export class PickReadback {
  constructor(renderer, maxPoints = 0) {
    this.renderer = renderer;
    this.maxSize = maxPoints;
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      count: 2,
      depthTexture: new THREE.DepthTexture(1, 1, THREE.FloatType),
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    });
    if (maxPoints) {
      // Native attribute gathering needs the remaining sampled texture slot for modifiers.
      this.coords = usesNativeWebGPU(renderer)
        ? new StorageBufferAttribute(new Uint32Array(maxPoints * 2), 2)
        : new THREE.DataTexture(
            new Uint32Array(2),
            1,
            1,
            THREE.RGIntegerFormat,
            THREE.UnsignedIntType,
          );
    }
    this.output = new THREE.WebGLRenderTarget(2, 1, { depthBuffer: false });
    this.basic = attributeMaterial(renderer, this.target.textures, this.coords);
    this.quad = isWebGPURenderer(renderer)
      ? new QuadMesh(this.basic)
      : new FullScreenQuad(this.basic);
  }

  resize(width, height, count, shrink = false) {
    const { target, coords, output, renderer } = this;
    const capacity = (current, needed) =>
      shrink || needed > current || needed * 4 < current
        ? Math.min(this.maxSize, THREE.MathUtils.ceilPowerOfTwo(needed))
        : current;
    target.setSize(
      capacity(target.width, width),
      capacity(target.height, height),
    );
    target.viewport.set(
      0,
      isWebGPURenderer(renderer) ? 0 : target.height - height,
      width,
      height,
    );
    const rows = capacity(output.height, count);
    output.setSize(2, rows);
    this.details?.setSize(PICK_WORDS, rows);
    if (coords.isStorageBufferAttribute) {
      coords.clearUpdateRanges();
      coords.addUpdateRange(0, count * 2);
      coords.needsUpdate = true;
      return coords.array;
    }
    if (coords.image.width !== rows) {
      coords.dispose();
      coords.image = {
        data: new Uint32Array(rows * 2),
        width: rows,
        height: 1,
      };
    }
    coords.needsUpdate = true;
    return coords.image.data;
  }

  begin() {
    const { renderer } = this;
    renderer.setRenderTarget(this.target);
    const color = renderer.getClearColor(new THREE.Color());
    const alpha = renderer.getClearAlpha();
    // Three's WebGL fallback applies the new target's scissor only at draw time.
    const fallback = renderer.backend?.isWebGLBackend;
    const scissor = renderer.getScissorTest();
    try {
      if (fallback) renderer.setScissorTest(false);
      renderer.setClearColor(0, 0);
      renderer.clear(true, true, false);
    } finally {
      renderer.setClearColor(color, alpha);
      if (fallback) renderer.setScissorTest(scissor);
    }
  }

  async read(count, attributes) {
    const { renderer, quad } = this;
    if (attributes)
      this.details ??= new THREE.WebGLRenderTarget(
        PICK_WORDS,
        this.output.height,
        { depthBuffer: false },
      );
    const output = attributes ? this.details : this.output;
    // The packed rows start at the bottom on all three backends.
    output.viewport.set(
      0,
      isWebGPURenderer(renderer) ? output.height - count : 0,
      output.width,
      count,
    );
    renderer.setRenderTarget(output);
    if (attributes) this.readAttributes(attributes);
    else {
      quad.material = this.basic;
      quad.render(renderer);
    }
    const bytes = new Uint8Array(output.width * count * 4);
    await readPixels(renderer, output, bytes, 0, count);
    return new DataView(bytes.buffer);
  }

  readAttributes({ display, entries, uniforms }) {
    const { renderer, quad, target, coords } = this;
    const create = (program) =>
      attributeMaterial(renderer, target.textures, coords, uniforms, program);
    this.defaultAttributes ??= create();
    if (!usesNativeWebGPU(renderer)) {
      quad.material = this.defaultAttributes;
      quad.render(renderer);
      return;
    }

    // Each native draw resolves only hits that belong to its source and modifier stack.
    const key = coords ? "pickPointAttributes" : "pickAttributes";
    for (const entry of entries) {
      quad.material = preparePickMaterial(
        display,
        entry,
        uniforms,
        key,
        this.defaultAttributes,
        create,
      );
      quad.render(renderer);
    }
  }

  dispose() {
    this.basic.dispose();
    this.defaultAttributes?.dispose();
    this.details?.dispose();
    this.output.dispose();
    this.coords?.dispose();
    this.target.dispose();
  }
}
