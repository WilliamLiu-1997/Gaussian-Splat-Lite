import * as THREE from "three";
import { readPixels } from "../../capture/pixels.js";
import { isWebGPURenderer, usesNativeWebGPU } from "../rendererUtils.js";
import { passCamera, triangle } from "../renderPasses.js";
import { PICK_WORDS, attributeMaterial } from "./PickAttributes.js";
import { PICK_TRIALS } from "./PickPoints.js";
import { createRankMesh } from "./PickRank.js";
import { createPickPass, preparePickMesh } from "./PickSource.js";
import { readWebGLPick } from "./readWebGLPick.js";

// Pack IDs, depths and optional attributes into one readback.
export class PickReadback {
  constructor(renderer, uniforms) {
    this.renderer = renderer;
    this.native = usesNativeWebGPU(renderer);
    this.fallback = isWebGPURenderer(renderer) && !this.native;
    if (!this.native) this.buffers = { gl: renderer.getContext(), idle: [] };
    this.target = new THREE.WebGLRenderTarget(PICK_TRIALS, 1, {
      count: 2,
      depthTexture: new THREE.DepthTexture(PICK_TRIALS, 1, THREE.FloatType),
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    });
    this.output = new THREE.WebGLRenderTarget(2, 1, { depthBuffer: false });
    this.details = new THREE.WebGLRenderTarget(PICK_WORDS, 1, {
      depthBuffer: false,
    });
    this.mesh = createRankMesh(renderer, this.target.textures, uniforms);
    this.attributePass = createPickPass("pickAttributes", triangle, (program) =>
      attributeMaterial(renderer, this.output.texture, uniforms, program),
    );

    if (this.fallback) {
      // A nested fallback render restores the outer framebuffer after this draw.
      this.mesh.onAfterRender = this.attributePass().mesh.onAfterRender =
        () => {
          const target = renderer.getRenderTarget();
          if (target !== this.readTarget) return;
          this.transfer = readWebGLPick(
            this.buffers,
            target.width,
            target.viewport.w,
          );
        };
    }
  }

  warmupPasses(program) {
    const passes = [];
    if (!program) passes.push([this.mesh, this.output]);
    passes.push([this.attributePass(program).mesh, this.details]);
    return passes;
  }

  clearBuffers() {
    if (!this.buffers) return;
    for (const buffer of this.buffers.idle) buffer.dispose();
    // Pending reads release their buffers when they see the old pool.
    this.buffers.idle = [];
  }

  shrinkResources() {
    this.clearBuffers();
    this.resize(1);
  }

  resize(count) {
    this.target.setSize(PICK_TRIALS, count);
    this.output.setSize(2, count);
    this.details.setSize(PICK_WORDS, count);
  }

  bind(target, count, bottom = 0) {
    target.viewport.set(0, bottom, target.width, count);
    this.renderer.setRenderTarget(target);
  }

  begin(count) {
    const { renderer, target } = this;
    if (count > target.height)
      this.resize(THREE.MathUtils.ceilPowerOfTwo(count));
    this.bind(target, count);
    const color = renderer.getClearColor(new THREE.Color());
    const alpha = renderer.getClearAlpha();
    // Three's WebGL fallback applies the new target's scissor only at draw time.
    const scissor = this.fallback && renderer.getScissorTest();
    try {
      if (this.fallback) renderer.setScissorTest(false);
      renderer.setClearColor(0, 0);
      renderer.clear(true, true, false);
    } finally {
      renderer.setClearColor(color, alpha);
      if (this.fallback) renderer.setScissorTest(scissor);
    }
  }

  async read(count, attributes) {
    const { renderer, mesh, output } = this;
    const result = attributes ? this.details : output;
    this.readTarget = result;
    const bottom = isWebGPURenderer(renderer) ? output.height - count : 0;
    this.bind(output, count, bottom);
    mesh.geometry.instanceCount = count;
    renderer.render(mesh, passCamera);
    if (attributes) {
      this.bind(result, count, bottom);
      this.readAttributes(attributes);
    }

    if (this.fallback) {
      const transfer = this.transfer;
      this.transfer = null;
      return transfer;
    }
    if (!this.native) return readWebGLPick(this.buffers, result.width, count);

    const bytes = new Uint8Array(result.width * count * 4);
    await readPixels(renderer, result, bytes, 0, count);
    return new DataView(bytes.buffer);
  }

  readAttributes({ display, entries, uniforms }) {
    const { renderer, attributePass: pass } = this;
    if (!this.native) {
      renderer.render(pass().mesh, passCamera);
      return;
    }

    // Each native draw resolves only hits that belong to its source and modifier stack.
    for (const entry of entries) {
      const mesh = preparePickMesh(display, entry, uniforms, pass);
      renderer.render(mesh, passCamera);
    }
  }

  dispose() {
    this.clearBuffers();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.attributePass().dispose();
    this.details.dispose();
    this.output.dispose();
    this.target.dispose();
  }
}
