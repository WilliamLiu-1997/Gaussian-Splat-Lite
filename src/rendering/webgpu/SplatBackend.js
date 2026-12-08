import { NodeSplatBackend } from "../tsl/SplatBackend.js";
import { ProjectedSplats } from "./ProjectedSplats.js";
/** Native WebGPU: fixed compute projection, visible compaction, GPU sort and indirect draw. */
export class WebGPUSplatBackend extends NodeSplatBackend {
  constructor(renderer, uniforms, options) {
    super(renderer, uniforms, options, undefined, (camera, stochastic) =>
      this.projection.vertexData(camera, stochastic),
    );
    this.kind = "webgpu";
    this.projection = new ProjectedSplats(renderer, uniforms);
  }
  dispose() {
    super.dispose();
    this.projection.dispose();
  }
}
