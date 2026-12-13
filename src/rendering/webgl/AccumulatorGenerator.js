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
export function createWebGLAccumulatorTarget(width, height, depth, needsSeeds) {
  const target = new THREE.WebGLArrayRenderTarget(width, height, depth, {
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
  const second = target.texture.clone();
  second.format = THREE.RGIntegerFormat;
  const depths = target.texture.clone();
  depths.format = THREE.RedIntegerFormat;
  depths.name = "SplatAccumulator.sortDepth";
  target.textures.push(second, depths);
  if (needsSeeds) {
    const seeds = depths.clone();
    seeds.name = "SplatAccumulator.stochasticSeeds";
    target.textures.push(seeds);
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
  const { width, height } = target;
  const layerSize = width * height;
  const end = base + count;
  uniforms.targetWidth.value = width;
  uniforms.targetCount.value = count;

  const previous = fullScreenQuad.material;
  if (!quad) fullScreenQuad.material = generator;
  try {
    for (
      let layer = Math.floor(base / layerSize);
      layer * layerSize < end;
      layer++
    ) {
      const localBase = base - layer * layerSize;
      uniforms.targetBase.value = localBase;
      const start = Math.max(0, localBase);
      const stop = Math.min(layerSize, localBase + count);
      const y = Math.floor(start / width);
      const rows = Math.ceil(stop / width) - y;
      if (rows === 1) target.scissor.set(start % width, y, stop - start, 1);
      else target.scissor.set(0, y, width, rows);

      renderer.setRenderTarget(target, layer);
      if (quad) renderer.render(quad, quad.camera);
      else fullScreenQuad.render(renderer);
    }
  } finally {
    if (!quad) fullScreenQuad.material = previous;
  }
}
