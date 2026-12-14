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
import { PICK_BINS, PICK_TRIALS } from "./PickPoints.js";
import { createPickSource } from "./PickSource.js";
import fragmentShader from "./pickFragment.glsl";
import vertexShader from "./pickVertex.glsl";

export function createPickMaterial(renderer, uniforms, single, program) {
  if (!isWebGPURenderer(renderer)) {
    return new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      defines: {
        SPLATS_PER_INSTANCE,
        GSL_PICK_SINGLE: single,
        GSL_PICK_TRIALS: PICK_TRIALS,
        GSL_PICK_BINS: PICK_BINS,
        GSL_PICK_POINTS: uniforms.pickPoints.value.length,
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
  const flat = (type, name) =>
    N.varying(N[type](0), name).setInterpolation(
      "flat",
      native ? "first" : null,
    );
  const clipDepth = renderer.reversedDepthBuffer
    ? flat("float", "gslPickDepth")
    : null;
  const packed = flat("uvec4", "gslSplat");
  const uv = flat("vec2", "gslPickCoord");
  const axes = flat("vec4", "gslPickAxes");
  const id = flat("uint", "gslPickId");

  const points = N.uniformArray(uniforms.pickPoints.value, "vec2");
  const bins = N.uniformArray(uniforms.pickBins.value, "int");

  function pointUv(index) {
    const delta = points.element(index).sub(uv);
    return N.vec2(delta.dot(axes.xy), delta.dot(axes.zw));
  }

  const vertexNode = N.Fn(({ camera }) => {
    const view = splatViewUniforms(uniforms, camera);
    const crop = uniformBinding(uniforms, "pickCrop", "vec4");
    const bounds = uniformBinding(uniforms, "pickBounds", "vec4");
    const { project } = createProjectionProgram(uniforms, view, {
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
    const count = uniformBinding(uniforms, "pickPointCount", "int");
    const position = (
      single
        ? N.vec4(N.positionGeometry.x, -0.5, 0, 1)
        : N.vec4(N.float(count).mul(-9), N.positionGeometry.x.negate(), 0, 1)
    ).toVar();
    const index = N.uint(N.instanceIndex)
      .mul(SPLATS_PER_INSTANCE)
      .add(N.uint(N.positionGeometry.z))
      .toVar();
    const globalIndex = uniformBinding(uniforms, "pickBase", "uint").add(index);
    id.assign(globalIndex.add(N.uint(1)));

    function draw(source) {
      const projected = project(source);
      N.If(projected.valid, () => {
        const corner = splatCorner(projected, params.z);
        const { clipCenter, supportRadius } = projected;
        clipDepth?.assign(clipCenter.z.div(clipCenter.w));
        const halfSize = view.renderSize.mul(0.5);
        uv.assign(clipCenter.xy.mul(halfSize).div(clipCenter.w));
        const inverseAxis = (axis) => {
          const pixels = axis.mul(halfSize);
          return pixels.mul(supportRadius.div(pixels.dot(pixels)));
        };
        axes.assign(
          N.vec4(inverseAxis(projected.axis1), inverseAxis(projected.axis2)),
        );
        if (single) {
          uv.assign(pointUv(N.int(0)));
          N.If(uv.dot(uv).lessThanEqual(corner.radiusSquared), () => {
            position.y.assign(0.5);
          });
        } else {
          const first = N.int(count).toVar();
          const end = N.int(0).toVar();
          const axis = uniformBinding(uniforms, "pickAxis", "vec4");
          const center = uv.dot(axis.xy).add(axis.z);
          const radius = projected.axis1
            .mul(halfSize)
            .length()
            .add(0.5)
            .mul(axis.w);
          const start = bins
            .element(N.int(center.sub(radius).clamp(0, PICK_BINS)))
            .toVar();
          const stop = bins
            .element(N.int(center.add(radius).add(1).clamp(0, PICK_BINS)))
            .toVar();
          N.Loop({ start, end: stop, type: "int", condition: "<" }, ({ i }) => {
            const offset = pointUv(i).toVar();
            N.If(offset.dot(offset).lessThanEqual(corner.radiusSquared), () => {
              first.assign(first.min(i));
              end.assign(i.add(1));
            });
          });
          // At x = 0 the edges cross exactly at first and end. The distant
          // base limits drift across all trials to less than a quarter row.
          N.If(end.greaterThan(0), () => {
            const rows = N.float(end.sub(first));
            const y = N.float(1).sub(
              N.float(first.add(end)).div(N.float(count)),
            );
            const w = N.float(1).sub(rows.div(N.float(count).mul(3)));
            position.assign(N.vec4(rows.mul(3), y, 0, w));
          });
        }
        packed.assign(
          N.uvec4(
            N.floatBitsToUint(projected.viewDepth),
            N.packHalf2x16(N.vec2(0, projected.kernelPower)),
            N.floatBitsToUint(projected.rgba.a),
            N.floatBitsToUint(corner.radiusSquared),
          ),
        );
      });
    }
    N.If(N.positionGeometry.z.greaterThanEqual(0), () => {
      if (native) read(index, draw);
      else {
        const count = uniformBinding(uniforms, "splatCount", "uint");
        N.If(index.lessThan(count), () => read(globalIndex, draw));
      }
    });
    return position;
  })();

  const hit = N.Fn(() => {
    const local = single ? uv : pointUv(N.int(N.screenCoordinate.y));
    const { alpha } = splatCoverage(packed, local, params);
    // An odd stride permutes the power-of-two strata for each Splat.
    const seed = id.mul(N.uint(0x9e3779b9)).toVar();
    seed.bitXorAssign(seed.shiftRight(16));
    seed.mulAssign(N.uint(0x7feb352d));
    seed.bitXorAssign(seed.shiftRight(15));
    const step = seed.shiftRight(8).bitOr(N.uint(1));
    const lane = N.uint(N.screenCoordinate.x);
    const rank = seed.add(lane.mul(step)).bitAnd(N.uint(PICK_TRIALS - 1));
    const jitter = N.float(seed.shiftRight(16)).add(0.5).div(65536);
    N.float(rank)
      .add(jitter)
      .greaterThanEqual(alpha.mul(PICK_TRIALS))
      .discard();
    return N.unpackUnorm4x8(id);
  })();

  // Larger unsigned keys are closer. Store the low byte in alpha so either
  // black MRT clear (alpha 0 or 1) ranks behind every finite depth.
  const key = N.select(
    packed.x.lessThan(N.uint(0x80000000)),
    packed.x.bitXor(N.uint(0x7fffffff)),
    packed.x,
  );
  return Object.assign(new NodeMaterial(), {
    vertexNode,
    fragmentNode: N.outputStruct(hit, N.unpackUnorm4x8(key).wzyx),
    depthNode:
      clipDepth ??
      N.viewZToOrthographicDepth(
        N.uintBitsToFloat(packed.x).negate(),
        N.cameraNear,
        N.cameraFar,
      ),
    blending: THREE.NoBlending,
    toneMapped: false,
    allowOverride: false,
  });
}
