import * as THREE from "three";
import { isWebGPURenderer } from "../rendererUtils.js";
import { IDENT_VERTEX_SHADER, passCamera, triangle } from "../renderPasses.js";
import { glslModifiers } from "../SplatModifier.js";
import { makeWebGLGenerateUniforms } from "../uniforms.js";
import { WebGLFallbackAccumulatorGenerator } from "../webgl-fallback/AccumulatorGenerator.js";
import splatGenerate from "./shaders/splatGenerate.glsl";
import { getShaders } from "./shaders.js";

// Default generate programs, keyed by their output attachments.
const defaultGenerators = [];
let webGLUniforms = null;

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
  target.texture.name = "SplatAccumulator.dataA";
  // Two textures hold the 24-byte 3D record. Sorting uses a separate float32 depth.
  const second = target.texture.clone();
  second.name = "SplatAccumulator.dataB";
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

function createClassicGenerator(index, program) {
  getShaders();
  webGLUniforms ??= makeWebGLGenerateUniforms();
  // Built-in values are shared; modifier parameters belong to their binding.
  const uniforms = { ...webGLUniforms };
  const material = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: IDENT_VERTEX_SHADER,
    fragmentShader: glslModifiers(splatGenerate, program, uniforms),
    uniforms,
    defines: { GSL_STOCHASTIC_SEEDS: index },
    depthTest: false,
    depthWrite: false,
  });
  return {
    uniforms,
    mesh: new THREE.Mesh(triangle, material),
    pendingProgram: program,
    dispose: () => material.dispose(),
  };
}

/** Warmup and both accumulators share a generator for each output format. */
export function getWebGLGenerator(renderer, needsSeeds, program) {
  const index = Number(needsSeeds);
  const modifiers = program.items.length ? program : null;
  if (isWebGPURenderer(renderer))
    return program.resource(
      `fallback-${index}`,
      () => new WebGLFallbackAccumulatorGenerator(needsSeeds, modifiers),
    );
  if (modifiers)
    return program.resource(`classic-${index}`, () =>
      createClassicGenerator(index, modifiers),
    );
  defaultGenerators[index] ??= createClassicGenerator(index, null);
  return defaultGenerators[index];
}

/** Boundary rows may be shared. The fragment shader discards neighboring entries. */
export function renderAccumulatorRange(
  renderer,
  target,
  { base, count },
  generator,
) {
  const { uniforms, mesh } = generator;
  const { width, height } = target;
  const layerSize = width * height;
  const end = base + count;
  uniforms.targetCount.value = count;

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
    renderer.render(mesh, passCamera);
  }
}
