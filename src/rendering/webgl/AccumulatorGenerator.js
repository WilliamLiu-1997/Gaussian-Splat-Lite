import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { SPLAT_TEX_HEIGHT, SPLAT_TEX_WIDTH } from "../../data/defines.js";
import { glslModifier } from "../SplatModifier.js";
import { isWebGPURenderer } from "../rendererUtils.js";
import { makeGenerateUniforms } from "../uniforms.js";
import { getShaders } from "./shaders.js";
import splatGenerate from "./shaders/splatGenerate.glsl";
import { IDENT_VERTEX_SHADER } from "./textureUtils.js";
// Default generate programs, keyed by their output attachments.
const webGLMaterials = [];
let webGLUniforms = null;
const fullScreenQuad = new FullScreenQuad(null);
/** Stochastic rendering stores per-Splat seeds in a third, R32UI attachment. */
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
  // The 24-byte record: see encodeMeshSplat() in splatDefines.glsl.
  const second = target.texture.clone();
  second.format = THREE.RGIntegerFormat;
  target.textures = [target.texture, second];
  if (needsSeeds) {
    const seeds = target.texture.clone();
    seeds.format = THREE.RedIntegerFormat;
    seeds.name = "SplatAccumulator.stochasticSeeds";
    target.textures.push(seeds);
  }
  return target;
}
/** The generate material for one output format, from a modifier program if given. */
export function getWebGLGenerateMaterial(needsSeeds, modifier) {
  const index = Number(needsSeeds);
  const create = () => {
    getShaders();
    webGLUniforms ??= makeGenerateUniforms();
    const uniforms = { ...webGLUniforms };
    return new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: IDENT_VERTEX_SHADER,
      fragmentShader: glslModifier(splatGenerate, modifier, uniforms),
      // Built-in values are shared; modifier parameters belong to their binding.
      uniforms,
      defines: {
        GSL_STOCHASTIC_SEEDS: index,
      },
      depthTest: false,
      depthWrite: false,
    });
  };
  if (modifier) return modifier.resource(`classic-${index}`, create);
  webGLMaterials[index] ??= create();
  return webGLMaterials[index];
}
export function generateWebGLAccumulator(options, material) {
  const previous = fullScreenQuad.material;
  fullScreenQuad.material = material;
  try {
    renderAccumulatorLayers(options, material.uniforms, () =>
      fullScreenQuad.render(options.renderer),
    );
  } finally {
    fullScreenQuad.material = previous;
  }
}
/** Draw row-aligned ranges into array layers with either WebGL renderer API. */
export function renderAccumulatorLayers(
  { renderer, target, base, count },
  uniforms,
  draw,
) {
  const nodeRenderer = isWebGPURenderer(renderer) ? renderer : null;
  const previous = {
    target: renderer.getRenderTarget(),
    face: renderer.getActiveCubeFace(),
    level: renderer.getActiveMipmapLevel(),
    xr: renderer.xr.enabled,
    autoClear: renderer.autoClear,
    mrt: nodeRenderer?.getMRT() ?? null,
  };
  uniforms.targetBase.value = base;
  uniforms.targetCount.value = count;
  const nextBase =
    Math.ceil((base + count) / SPLAT_TEX_WIDTH) * SPLAT_TEX_WIDTH;
  const layerSize = SPLAT_TEX_WIDTH * SPLAT_TEX_HEIGHT;
  try {
    renderer.xr.enabled = false;
    renderer.autoClear = false;
    nodeRenderer?.setMRT(null);
    while (base < nextBase) {
      const layer = Math.floor(base / layerSize);
      uniforms.targetLayer.value = layer;
      const layerBase = layer * layerSize;
      const yStart = Math.floor((base - layerBase) / SPLAT_TEX_WIDTH);
      const yEnd = Math.min(
        SPLAT_TEX_HEIGHT,
        Math.ceil((nextBase - layerBase) / SPLAT_TEX_WIDTH),
      );
      target.scissor.set(0, yStart, SPLAT_TEX_WIDTH, yEnd - yStart);
      renderer.setRenderTarget(target, layer);
      draw();
      base += SPLAT_TEX_WIDTH * (yEnd - yStart);
    }
  } finally {
    renderer.setRenderTarget(previous.target, previous.face, previous.level);
    nodeRenderer?.setMRT(previous.mrt);
    renderer.xr.enabled = previous.xr;
    renderer.autoClear = previous.autoClear;
  }
}
