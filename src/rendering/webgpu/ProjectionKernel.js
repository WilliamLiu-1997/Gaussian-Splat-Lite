import { createGenerateProgram } from "../tsl/GenerateProgram.js";
import { encodeProjectedRgb, packProjection } from "../tsl/ProjectionCodec.js";
import { createProjectionProgram } from "../tsl/ProjectionProgram.js";
import { N, stochasticHash, uniformBinding } from "../tsl/shaderUtils.js";
import { INVALID_SORT_KEY, RADIX_SORT_MODE_IDS } from "./RadixSort.js";

const WORKGROUP_SIZE = 256;

// An eye that misses a shared slot starts with zero alpha and a collapsed quad.
function eyeOutput() {
  return {
    geometry: N.uvec4(0, N.floatBitsToUint(N.float(-1)), 0, 0).toVar(),
    kernel: N.uint(0).toVar(),
    visible: N.bool(false).toVar(),
  };
}

/** Builds a projection graph from bindings owned by ProjectedSplats. */
export function createProjectionKernel({
  uniforms,
  modifierProgram,
  keys,
  sortValues,
  counter,
  cache,
}) {
  const u = (name, type) => uniformBinding(uniforms, name, type);
  const generate = createGenerateProgram({
    uniforms,
    modifierProgram,
    language: "wgsl",
  });
  const additive = u("additive", "uint");
  const base = u("targetBase", "uint");
  const viewCount = u("viewCount", "int");
  const stereo = viewCount.equal(2);
  const {
    projectCenter,
    projectShape,
    prepareShape,
    visibleAlpha,
    maxStdDev,
    minAlpha,
    clipXY,
    focalAdjustment,
  } = createProjectionProgram(uniforms);
  const eyes = ["", "1"].map((suffix) => {
    const renderSize = u(`renderSize${suffix}`, "vec2");
    return {
      projectionMatrix: u(`projectionMatrix${suffix}`, "mat4"),
      renderToViewQuat: u(`renderToViewQuat${suffix}`, "vec4"),
      renderToViewPos: u(`renderToViewPos${suffix}`, "vec3"),
      renderToViewScale: u(`renderToViewScale${suffix}`, "float"),
      near: u(`near${suffix}`, "float"),
      far: u(`far${suffix}`, "float"),
      renderSize,
      blurVariance: u(`blurVariance${suffix}`, "vec2"),
      pixelScale: renderSize.mul(focalAdjustment).mul(0.5),
    };
  });
  const direction = u("sortDirection", "vec3");
  const sortOffset = u("sortOffset", "vec3");
  const radial = u("sortRadial", "bool");
  const sortMode = u("sortMode", "uint");
  const front = sortMode.equal(N.uint(RADIX_SORT_MODE_IDS.front));
  const centerRange = clipXY.abs().max(1).mul(1.000001);

  return N.Fn(() => {
    const index = N.uint(N.instanceIndex);
    const mappingIndex = base.add(index).toVar();
    // Hidden ranges and deleted splats still occupy their mapping indices.
    const sortKey = N.uint(INVALID_SORT_KEY).toVar();

    const discard = () => {
      keys.element(mappingIndex).assign(sortKey);
      N.Return();
    };

    let centers;
    const cull = (center) => {
      const left = projectCenter(eyes[0], center);
      const right = projectCenter(eyes[1], center, stereo);
      centers = [left, right];
      N.If(left.visible.or(right.visible).not(), discard);
    };

    const emit = (splat) => {
      N.If(visibleAlpha(splat.rgba.a).not(), discard);
      const shape = prepareShape(splat, splat.rgba.a, splat.shapeAmount);
      const left = eyeOutput();
      const right = eyeOutput();

      const projectEye = (eye, output) => {
        const view = eyes[eye];
        const center = centers?.[eye] ?? projectCenter(view, splat.center);
        N.If(center.visible, () => {
          projectShape(view, center, shape, (result) => {
            const ndc = center.clipCenter.xy.div(center.clipCenter.w).toVar();
            const axis1 = result.axis1.toVar();
            const axis2 = result.axis2.toVar();
            // Reject only quads wholly outside the viewport.
            const extent = axis1.abs().add(axis2.abs());
            N.If(N.all(ndc.abs().lessThanEqual(extent.add(1))), () => {
              const packed = packProjection(
                {
                  ...result,
                  axis1,
                  axis2,
                  kernelPower: shape.kernelPower,
                  ndc,
                },
                view.pixelScale,
                centerRange,
                minAlpha,
                maxStdDev,
              );
              output.geometry.assign(packed.geometry);
              output.kernel.assign(packed.kernel.bitOr(additive));
              output.visible.assign(true);
            });
          });
        });
      };

      projectEye(0, left);
      N.If(stereo, () => {
        projectEye(1, right);
      });

      N.If(left.visible.or(right.visible), () => {
        // Compact the visible projections into the cache.
        const slot = N.atomicAdd(counter.element(0), N.uint(1)).toVar();
        const color = splat.finishColor?.() ?? splat.rgba.rgb;
        const rgb = encodeProjectedRgb(color.max(0)).toVar();
        const coord = cache.coord(slot);
        coord.y.mulAssign(viewCount);
        cache.write(coord, left, rgb);
        N.If(stereo, () => {
          cache.write(coord.add(N.ivec3(0, 1, 0)), right, rgb);
        });

        const center = splat.center.add(sortOffset);
        const metric = N.float().toVar();
        N.If(radial, () => {
          metric.assign(center.length());
        }).Else(() => {
          metric.assign(center.dot(direction));
        });
        const bits = N.floatBitsToUint(metric);
        // Non-finite metrics draw last; INVALID_SORT_KEY marks absence.
        const key = N.uint(INVALID_SORT_KEY - 1).toVar();
        N.If(
          bits.bitAnd(N.uint(0x7fffffff)).lessThan(N.uint(0x7f800000)),
          () => {
            // Signed float bits in ascending order, preserved across
            // negative view depths; inverted for back-to-front keys.
            const ascending = N.select(
              bits.bitAnd(N.uint(0x80000000)).notEqual(0),
              bits.bitXor(N.uint(0xffffffff)),
              bits.bitXor(N.uint(0x80000000)),
            );
            key.assign(
              ascending.bitXor(N.select(front, N.uint(0), N.uint(0xffffffff))),
            );
          },
        );

        N.If(front, () => {
          // Only the low 16 bits participate in sorting. The 15-bit hash
          // leaves bit 31 clear so the packed key cannot be INVALID_SORT_KEY.
          const hash = stochasticHash(splat.stochasticSeed);
          sortKey.assign(key.shiftRight(16).bitOr(hash.shiftLeft(16)));
        }).Else(() => {
          const fast = sortMode.equal(N.uint(RADIX_SORT_MODE_IDS.fast));
          sortKey.assign(N.select(fast, key.shiftRight(8), key));
        });
        sortValues.element(mappingIndex).assign(slot);
      });
    };

    // A modifier can move an otherwise invisible center into view.
    generate(index, emit, modifierProgram ? undefined : cull);
    keys.element(mappingIndex).assign(sortKey);
  })()
    .compute(1, [WORKGROUP_SIZE])
    .setName("Splat project compact");
}
