import * as THREE from "three";
import { NodeMaterial, QuadMesh } from "three/webgpu";
import { packAccumulator } from "../tsl/AccumulatorCodec.js";
import { createGenerateProgram } from "../tsl/GenerateProgram.js";
import { N, uniformBinding } from "../tsl/shaderUtils.js";
import { makeWebGLGenerateUniforms } from "../uniforms.js";
import sortMetric from "../webgl/shaders/sortMetric.glsl";

const splatSortMetric = N.glslFn(sortMetric);

/**
 * Rasterizes Splat records, and for stochastic targets stable sampling seeds,
 * into integer textures.
 */
export class WebGLFallbackAccumulatorGenerator {
  constructor(needsSeeds, modifierProgram = null) {
    this.uniforms = makeWebGLGenerateUniforms();
    this.material = new NodeMaterial();
    this.quad = new QuadMesh(this.material);
    this.material.vertexNode = N.vec4(N.positionGeometry.xy, 0, 1);
    const targetBase = uniformBinding(this.uniforms, "targetBase", "int");
    const targetWidth = uniformBinding(this.uniforms, "targetWidth", "int");
    const generate = createGenerateProgram({
      uniforms: this.uniforms,
      modifierProgram,
    });
    const second = N.property("uvec4", "gslAccumulatorB");
    const seed = N.property("uint", "gslAccumulatorSeed");
    const depth = N.property("uint", "gslSortDepth");
    const direction = uniformBinding(this.uniforms, "sortDirection", "vec3");
    const radial = uniformBinding(this.uniforms, "sortRadial", "bool");
    const first = N.Fn(() => {
      // TSL texture loads and scissor rectangles use the same top-left origin.
      const pixel = N.ivec2(N.screenCoordinate.xy);
      const index = N.uint(
        pixel.y.mul(targetWidth).add(pixel.x).sub(targetBase),
      );
      const accumulatorA = N.uvec4(0).toVar();
      second.assign(N.uvec4(0));
      const writeDepth = (center) =>
        depth.assign(
          N.floatBitsToUint(splatSortMetric(center, direction, radial)),
        );
      const emit = (splat) => {
        const packed = packAccumulator(splat);
        accumulatorA.assign(packed.first);
        second.assign(packed.second);
      };
      const stochasticSeed = generate(index, emit, writeDepth);
      if (needsSeeds) seed.assign(stochasticSeed);
      return accumulatorA;
    })();
    this.material.fragmentNode = needsSeeds
      ? N.outputStruct(first, second, depth, seed)
      : N.outputStruct(first, second, depth);
    this.material.depthTest = false;
    this.material.depthWrite = false;
    this.material.blending = THREE.NoBlending;
    this.material.toneMapped = false;
  }
  dispose() {
    this.material.dispose();
  }
}
/** A modifier program's generator for one output format. */
export function getFallbackModifierGenerator(needsSeeds, program) {
  return program.resource(
    `fallback-${Number(needsSeeds)}`,
    () => new WebGLFallbackAccumulatorGenerator(needsSeeds, program),
  );
}
