import { nodeFragmentModifier } from "../fragmentModifiers.js";
import { usesNativeWebGPU } from "../rendererUtils.js";
import { createSplatNodeMaterial } from "./SplatMaterial.js";
/** Drawing shared by both WebGPURenderer backends. */
export class NodeSplatBackend {
  constructor(renderer, uniforms, options, orderingNode, vertexData) {
    this.renderer = renderer;
    const modify = nodeFragmentModifier(
      options.fragmentModifiers,
      options.fragmentParameters,
      usesNativeWebGPU(renderer) ? "wgsl" : "glsl",
    );
    const createMaterial = (stochastic) =>
      createSplatNodeMaterial({
        uniforms,
        ...options,
        modify,
        orderingNode,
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
