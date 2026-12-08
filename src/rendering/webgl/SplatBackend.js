import { glslFragmentModifier } from "../fragmentModifiers.js";
import { OrderingTexture } from "./OrderingTexture.js";
import { createWebGLSplatMaterial } from "./SplatMaterial.js";
import { getShaders } from "./shaders.js";
import { uploadU32DataTextureRows } from "./textureUtils.js";
/** WebGL materials and ordering-texture uploads. */
export class WebGLSplatBackend {
  constructor(
    renderer,
    uniforms,
    { fragmentModifiers, fragmentParameters, ...options },
  ) {
    this.renderer = renderer;
    this.uniforms = uniforms;
    this.kind = "webgl";
    this.ordering = new OrderingTexture();
    const fragmentShader = glslFragmentModifier(
      getShaders().splatFragment,
      fragmentModifiers,
      fragmentParameters,
      uniforms,
    );
    const createMaterial = (stochastic) =>
      createWebGLSplatMaterial(
        renderer.capabilities,
        uniforms,
        { ...options, fragmentShader },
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
  getOrderingCapacity(count) {
    return this.ordering.getCapacity(count);
  }
  get cpuOrdering() {
    return this.ordering.data;
  }
  setCPUOrdering(update) {
    this.uniforms.ordering.value = this.ordering.update(
      update,
      (texture, rows) => {
        uploadU32DataTextureRows(
          this.renderer,
          texture,
          texture.image.width,
          rows,
          update.ordering,
        );
      },
    );
  }
  dispose() {
    this.ordering.dispose();
    this.sortedMaterial.dispose();
    this.stochasticMaterial.dispose();
  }
}
