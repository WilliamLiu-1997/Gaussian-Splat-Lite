import { createSplatNodeMaterial } from "./SplatMaterial.js";
/** Drawing shared by both WebGPURenderer backends. */
export class NodeSplatBackend {
  constructor(renderer, uniforms, options, vertexData) {
    this.renderer = renderer;
    const createMaterial = (stochastic) =>
      createSplatNodeMaterial({
        uniforms,
        ...options,
        vertexData,
        stochastic,
      });
    this.sortedMaterial = createMaterial(false);
    this.stochasticMaterial = createMaterial(true);
  }
  selectMaterial(stochastic) {
    return stochastic ? this.stochasticMaterial : this.sortedMaterial;
  }
  dispose() {
    this.sortedMaterial.dispose();
    this.stochasticMaterial.dispose();
  }
}
