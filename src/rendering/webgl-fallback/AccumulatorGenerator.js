import * as THREE from "three";
import { NodeMaterial } from "three/webgpu";
import { SPLAT_TEX_WIDTH } from "../../data/defines.js";
import { triangle } from "../renderPasses.js";
import { packAccumulator } from "../tsl/AccumulatorCodec.js";
import { createGenerateProgram } from "../tsl/GenerateProgram.js";
import { N, stochasticHash, uniformBinding } from "../tsl/shaderUtils.js";
import { makeWebGLGenerateUniforms } from "../uniforms.js";
import sortMetric from "../webgl/shaders/sortMetric.glsl";

const splatSortMetric = N.glslFn(sortMetric);
// Return all three outputs together so TSL retains writes used only by the second texture.
const accumulatorRecord = N.struct({
  first: "uvec4",
  second: "uvec4",
  depth: "uint",
});

/** Rasterizes Splat records and sort depths into integer textures. */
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

    const direction = uniformBinding(this.uniforms, "sortDirection", "vec3");
    const radial = uniformBinding(this.uniforms, "sortRadial", "bool");
    const result = N.Fn(() => {
      // TSL texture loads and scissor rectangles use the same top-left origin.
      const pixel = N.ivec2(N.screenCoordinate.xy);
      const index = N.uint(
        pixel.y.mul(N.int(SPLAT_TEX_WIDTH)).add(pixel.x).sub(targetBase),
      );
      const first = N.uvec4(0).toVar();
      const second = N.uvec4(0).toVar();
      const depth = N.uint(0).toVar();

      const writeSortData = (center, stochasticSeed) => {
        const bits = N.floatBitsToUint(
          splatSortMetric(center, direction, radial),
        );
        // Front-to-back sorting uses only the high 16 bits of the depth.
        depth.assign(
          needsSeeds
            ? bits
                .bitAnd(N.uint(0xffff0000))
                .bitOr(stochasticHash(stochasticSeed))
            : bits,
        );
      };
      const emit = (splat) => {
        const packed = packAccumulator(splat);
        first.assign(packed.first);
        if (!needsSeeds)
          first.w.bitOrAssign(
            uniformBinding(this.uniforms, "additive", "uint"),
          );
        second.assign(packed.second);
      };
      generate(index, emit, writeSortData);
      return accumulatorRecord(first, second, depth);
    })();

    material.fragmentNode = N.outputStruct(
      result.get("first"),
      result.get("second"),
      result.get("depth"),
    );
    material.depthTest = false;
    material.depthWrite = false;
    material.blending = THREE.NoBlending;
    material.toneMapped = false;
  }
  dispose() {
    this.mesh.material.dispose();
  }
}
