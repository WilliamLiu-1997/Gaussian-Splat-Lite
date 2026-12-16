import * as THREE from "three";
import { SPLATS_PER_INSTANCE } from "../SplatGeometry.js";
import { registerStochasticSplatMaterial } from "../StochasticSplatMaterial.js";
import { getShaders } from "./shaders.js";
/** Sorted and stochastic variants keep separate programs. */
export function createWebGLSplatMaterial(
  capabilities,
  uniforms,
  options,
  stochastic,
) {
  const shaders = getShaders();
  // Raw programs are keyed by our shaders and defines, including only the
  // renderer settings the Splat shaders consume.
  const material = new THREE.RawShaderMaterial({
    ...options,
    defines: {
      SPLATS_PER_INSTANCE,
      GSL_STOCHASTIC: Number(stochastic),
      USE_LOGARITHMIC_DEPTH_BUFFER: capabilities.logarithmicDepthBuffer,
      USE_REVERSED_DEPTH_BUFFER: capabilities.reversedDepthBuffer,
      PREMULTIPLIED_ALPHA: options.premultipliedAlpha,
    },
    glslVersion: THREE.GLSL3,
    vertexShader: shaders.splatVertex,
    fragmentShader: shaders.splatFragment,
    uniforms,
    side: THREE.FrontSide,
    allowOverride: false,
  });
  if (stochastic) {
    registerStochasticSplatMaterial(material, () =>
      createCoverageVariant(material),
    );
  }
  return material;
}

/** Shares the existing Splat shader and uniforms, adding four-sample coverage. */
function createCoverageVariant(source) {
  // ShaderMaterial.copy would try to clone the bound render target textures.
  const template = Object.create(source);
  template.uniforms = {};
  const material = new THREE.RawShaderMaterial().copy(template);
  material.uniforms = source.uniforms;
  material.defines.GSL_COVERAGE_SAMPLES = 4;
  material.fragmentShader = `#extension GL_OES_sample_variables : require\n${source.fragmentShader}`;
  return material;
}
