import * as THREE from "three";
import { NodeMaterial } from "three/webgpu";
import { SPLAT_TEX_WIDTH } from "../../data/defines.js";
import { packAccumulator } from "../tsl/AccumulatorCodec.js";
import { createGenerateProgram } from "../tsl/GenerateProgram.js";
import { N, uniformBinding } from "../tsl/shaderUtils.js";
import { makeWebGLGenerateUniforms } from "../uniforms.js";
import sortMetric from "../webgl/shaders/sortMetric.glsl";
import { triangle } from "../webgl/textureUtils.js";

const splatSortMetric = N.glslFn(sortMetric);

/**
 * Rasterizes Splat records, and for stochastic targets stable sampling seeds,
 * into integer textures.
 */
export class WebGLFallbackAccumulatorGenerator {
  constructor(needsSeeds, modifierProgram = null) {
    this.pendingProgram = modifierProgram;
    this.uniforms = makeWebGLGenerateUniforms();
    const material = new NodeMaterial();
    material.name = "Splats / Generate";
    this.mesh = new THREE.Mesh(triangle, material);
    material.vertexNode = N.vec4(N.positionGeometry.xy, 0, 1);

    const targetBase = uniformBinding(this.uniforms, "targetBase", "int");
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
        pixel.y.mul(N.int(SPLAT_TEX_WIDTH)).add(pixel.x).sub(targetBase),
      );
      const accumulatorA = N.uvec4(0).toVar();
      second.assign(N.uvec4(0));
      const writeSortData = (center, stochasticSeed) => {
        depth.assign(
          N.floatBitsToUint(splatSortMetric(center, direction, radial)),
        );
        if (needsSeeds) seed.assign(stochasticSeed);
      };
      const emit = (splat) => {
        const packed = packAccumulator(splat);
        accumulatorA.assign(packed.first);
        second.assign(packed.second);
      };
      generate(index, emit, writeSortData);
      return accumulatorA;
    })();
    material.fragmentNode = needsSeeds
      ? N.outputStruct(first, second, depth, seed)
      : N.outputStruct(first, second, depth);
    material.depthTest = false;
    material.depthWrite = false;
    material.blending = THREE.NoBlending;
    material.toneMapped = false;
  }
  dispose() {
    this.mesh.material.dispose();
  }
}
