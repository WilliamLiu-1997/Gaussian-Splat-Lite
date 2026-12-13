import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { glslModifiers } from "../SplatModifier.js";
import { makeWebGLGenerateUniforms } from "../uniforms.js";
import { getShaders } from "./shaders.js";
import splatGenerate from "./shaders/splatGenerate.glsl";
import { IDENT_VERTEX_SHADER } from "./textureUtils.js";
// Default generate programs, keyed by their output attachments.
const webGLMaterials = [];
let webGLUniforms = null;
const fullScreenQuad = new FullScreenQuad(null);
export function createWebGLAccumulatorTarget(width, height, needsSeeds) {
  const target = new THREE.WebGLRenderTarget(width, height, {
    count: needsSeeds ? 4 : 3,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: false,
    magFilter: THREE.NearestFilter,
    minFilter: THREE.NearestFilter,
    format: THREE.RGBAIntegerFormat,
    type: THREE.UnsignedIntType,
  });
  target.scissorTest = true;
  // Two textures hold the 24-byte 3D record. Sorting uses a separate float32 depth.
  const [, second, depths, seeds] = target.textures;
  second.format = THREE.RGIntegerFormat;
  depths.format = THREE.RedIntegerFormat;
  depths.name = "SplatAccumulator.sortDepth";
  if (seeds) {
    seeds.format = THREE.RedIntegerFormat;
    seeds.name = "SplatAccumulator.stochasticSeeds";
  }
  return target;
}
/** The generate material for one output format, from a modifier program if given. */
export function getWebGLGenerateMaterial(needsSeeds, program) {
  const index = Number(needsSeeds);
  const create = () => {
    getShaders();
    webGLUniforms ??= makeWebGLGenerateUniforms();
    const uniforms = { ...webGLUniforms };
    return new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: IDENT_VERTEX_SHADER,
      fragmentShader: glslModifiers(splatGenerate, program, uniforms),
      // Built-in values are shared; modifier parameters belong to their binding.
      uniforms,
      defines: {
        GSL_STOCHASTIC_SEEDS: index,
      },
      depthTest: false,
      depthWrite: false,
    });
  };
  if (program) return program.resource(`classic-${index}`, create);
  webGLMaterials[index] ??= create();
  return webGLMaterials[index];
}

/** Boundary rows may be shared. The fragment shader discards neighboring entries. */
export function renderAccumulatorRange(
  renderer,
  target,
  { base, count },
  generator,
) {
  const { uniforms, quad } = generator;
  const { width } = target;
  uniforms.targetBase.value = base;
  uniforms.targetWidth.value = width;
  uniforms.targetCount.value = count;

  const y = Math.floor(base / width);
  const rows = Math.ceil((base + count) / width) - y;
  if (rows === 1) target.scissor.set(base % width, y, count, 1);
  else target.scissor.set(0, y, width, rows);
  renderer.setRenderTarget(target);
  if (quad) return renderer.render(quad, quad.camera);

  const previous = fullScreenQuad.material;
  fullScreenQuad.material = generator;
  try {
    fullScreenQuad.render(renderer);
  } finally {
    fullScreenQuad.material = previous;
  }
}
