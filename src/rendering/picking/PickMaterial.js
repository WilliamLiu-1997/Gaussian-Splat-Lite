import * as THREE from "three";
import { NodeMaterial } from "three/webgpu";
import { isWebGPURenderer, usesNativeWebGPU } from "../rendererUtils.js";
import { SPLATS_PER_INSTANCE } from "../SplatGeometry.js";
import { createProjectionProgram } from "../tsl/ProjectionProgram.js";
import {
  fragmentParameters,
  splatCorner,
  splatCoverage,
} from "../tsl/SplatKernel.js";
import { N, uniformBinding } from "../tsl/shaderUtils.js";
import { splatViewUniforms } from "../tsl/viewUniforms.js";
import { createPickSource, packBytes } from "./PickSource.js";
import fragmentShader from "./pickFragment.glsl";
import vertexShader from "./pickVertex.glsl";

export function createPickMaterial(renderer, uniforms, program) {
  if (!isWebGPURenderer(renderer)) {
    return new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      defines: {
        SPLATS_PER_INSTANCE,
        USE_REVERSED_DEPTH_BUFFER: renderer.capabilities.reversedDepthBuffer,
      },
      uniforms,
      vertexShader,
      fragmentShader,
      blending: THREE.NoBlending,
      allowOverride: false,
    });
  }

  const native = usesNativeWebGPU(renderer);
  const read = createPickSource(uniforms, native, program);
  const params = fragmentParameters(uniforms);
  const threshold = uniformBinding(uniforms, "pickAlpha", "float");
  const packed = N.varyingProperty("uvec4", "gslSplat");
  const uv = N.varyingProperty("vec2", "gslSplatUv");
  const id = N.varyingProperty("uint", "gslPickId");

  const vertexNode = N.Fn(({ camera }) => {
    const view = splatViewUniforms(uniforms, camera);
    const crop = uniformBinding(uniforms, "pickCrop", "vec4");
    const bounds = uniformBinding(uniforms, "pickBounds", "vec4");
    const { project } = createProjectionProgram(uniforms, view, {
      threshold,
      intersects(clipCenter, scales, supportRadius) {
        const visible = N.bool(true).toVar();
        N.If(crop.x.max(crop.y).greaterThan(1), () => {
          const cropped = clipCenter.xy
            .mul(crop.xy)
            .add(crop.zw.mul(clipCenter.w));
          const gap = cropped.abs().sub(clipCenter.w).mul(bounds.xy);
          const size = scales.abs();
          const largest = size.x.max(size.y).max(size.z);
          const radius = supportRadius.mul(
            largest.mul(bounds.z).add(clipCenter.w.mul(bounds.w)),
          );
          visible.assign(gap.x.max(gap.y).lessThanEqual(radius));
        });
        return visible;
      },
    });
    const position = N.vec4(0, 0, 2, 1).toVar();
    const index = N.uint(N.instanceIndex)
      .mul(SPLATS_PER_INSTANCE)
      .add(N.uint(N.positionGeometry.z))
      .toVar();
    const globalIndex = uniformBinding(uniforms, "pickBase", "uint").add(index);
    id.assign(globalIndex.add(N.uint(1)));
    packed.assign(N.uvec4(0));
    uv.assign(N.vec2(0));
    function draw(source) {
      const projected = project(source);
      N.If(projected.valid, () => {
        const corner = splatCorner(projected, params.z);
        const xy = corner.xy.mul(crop.xy).add(crop.zw);
        position.assign(
          N.vec4(xy.mul(projected.clipCenter.w), projected.clipCenter.zw),
        );
        packed.assign(
          N.uvec4(
            N.floatBitsToUint(projected.viewDepth),
            N.packHalf2x16(N.vec2(0, projected.kernelPower)),
            N.floatBitsToUint(projected.rgba.a),
            N.floatBitsToUint(corner.radiusSquared),
          ),
        );
        uv.assign(corner.uv);
      });
    }
    if (native) read(index, draw);
    else {
      const count = uniformBinding(uniforms, "splatCount", "uint");
      N.If(index.lessThan(count), () => read(globalIndex, draw));
    }
    return position;
  })();
  const hit = N.Fn(() => {
    splatCoverage(packed, uv, params, threshold);
    return packBytes(id);
  })();
  return Object.assign(new NodeMaterial(), {
    vertexNode,
    fragmentNode: N.outputStruct(hit, packBytes(packed.x)),
    depthNode: renderer.reversedDepthBuffer
      ? null
      : N.viewZToOrthographicDepth(
          N.uintBitsToFloat(packed.x).negate(),
          N.cameraNear,
          N.cameraFar,
        ),
    blending: THREE.NoBlending,
    toneMapped: false,
    allowOverride: false,
  });
}
