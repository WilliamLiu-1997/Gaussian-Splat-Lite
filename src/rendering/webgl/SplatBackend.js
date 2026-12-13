import { createWebGLSplatMaterial } from "./SplatMaterial.js";
/** Classic WebGL draw materials. */
export class WebGLSplatBackend {
  constructor(renderer, uniforms, options) {
    this.renderer = renderer;
    this.kind = "webgl";
    const createMaterial = (stochastic) =>
      createWebGLSplatMaterial(
        renderer.capabilities,
        uniforms,
        options,
        stochastic,
      );
    this.sortedMaterial = createMaterial(false);
    this.stochasticMaterial = createMaterial(true);
    const extension = renderer
      .getContext()
      .getExtension("WEBGL_provoking_vertex");
    extension?.provokingVertexWEBGL(extension.FIRST_VERTEX_CONVENTION_WEBGL);
  }
  selectMaterial(stochastic) {
    return stochastic ? this.stochasticMaterial : this.sortedMaterial;
  }
  dispose() {
    this.sortedMaterial.dispose();
    this.stochasticMaterial.dispose();
  }
}
