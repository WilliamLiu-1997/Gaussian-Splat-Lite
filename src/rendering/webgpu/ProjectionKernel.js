import { createGenerateProgram } from "../tsl/GenerateProgram.js";
import { createProjectionProgram } from "../tsl/ProjectionProgram.js";
import { N, uniformBinding } from "../tsl/shaderUtils.js";
import { INVALID_SORT_KEY, RADIX_SORT_MODE_IDS } from "./RadixSort.js";

const WORKGROUP_SIZE = 256;

/** Builds a projection graph from bindings owned by ProjectedSplats. */
export function createProjectionKernel({
  uniforms,
  eyeCount,
  modifierProgram,
  keys,
  seeds,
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
  const base = u("targetBase", "uint");
  const focalAdjustment = u("focalAdjustment", "float");
  // Eye 0 reads the unsuffixed uniforms; later eyes append their index.
  const eyes = Array.from({ length: eyeCount }, (_, eye) =>
    eye ? `${eye}` : "",
  ).map((suffix) => {
    const renderSize = u(`renderSize${suffix}`, "vec2");
    return {
      project: createProjectionProgram(uniforms, {
        projectionMatrix: u(`projectionMatrix${suffix}`, "mat4"),
        renderToViewQuat: u(`renderToViewQuat${suffix}`, "vec4"),
        renderToViewPos: u(`renderToViewPos${suffix}`, "vec3"),
        renderToViewScale: u(`renderToViewScale${suffix}`, "float"),
        near: u(`near${suffix}`, "float"),
        far: u(`far${suffix}`, "float"),
        renderSize,
      }),
      pixelScale: renderSize.mul(focalAdjustment).mul(0.5),
    };
  });
  const viewStride = u("viewStride", "uint");
  const direction = u("sortDirection", "vec3");
  const sortOffset = u("sortOffset", "vec3");
  const radial = u("sortRadial", "bool");
  const sortMode = u("sortMode", "uint");
  const front = sortMode.equal(N.uint(RADIX_SORT_MODE_IDS.front));
  const centerRange = u("clipXY", "float").abs().max(1).mul(1.000001);
  const minAlpha = u("minAlpha", "float");
  const maxStdDev = u("maxStdDev", "float");
  return N.Fn(() => {
    const index = N.uint(N.instanceIndex);
    const mappingIndex = base.add(index).toVar();
    // Hidden ranges and deleted splats still occupy their mapping indices.
    const sortKey = N.uint(INVALID_SORT_KEY).toVar();
    generate(index, (splat) => {
      const source = {
        center: splat.center,
        lnScales: splat.lnScales,
        quaternion: splat.quaternion,
        rgb: splat.rgba.rgb,
        alphaShape: N.vec2(splat.rgba.a, splat.shapeAmount),
      };
      const projected = eyes.map(({ project }) => {
        const projection = project(source);
        const extent = projection.axis1.abs().add(projection.axis2.abs());
        const ndc = projection.clipCenter.xy.div(projection.clipCenter.w);
        // Reject only quads wholly outside the viewport; clipXY and every
        // existing visual cutoff remain part of the shared projection math.
        const onscreen = N.all(ndc.abs().lessThanEqual(extent.add(1)));
        return { projection, ndc, visible: projection.valid.and(onscreen) };
      });
      // Shared culling keeps Splats any eye draws.
      const visible = projected
        .slice(1)
        .reduce((any, eye) => any.or(eye.visible), projected[0].visible);
      N.If(visible, () => {
        // Compact survivors and their stable seeds into the same slots.
        const slot = N.atomicAdd(counter.element(0), N.uint(1)).toVar();
        projected.forEach(({ projection, ndc, visible: eyeVisible }, eye) => {
          const cacheIndex = viewStride.mul(eye).add(slot);
          const write = () => {
            cache.write(
              cacheIndex,
              projection,
              ndc,
              eyes[eye].pixelScale,
              centerRange,
              minAlpha,
              maxStdDev,
            );
          };
          if (eyeCount > 1) {
            N.If(eyeVisible, write).Else(() => {
              cache.writeHidden(cacheIndex);
            });
          } else {
            write();
          }
        });
        N.If(front, () => {
          seeds.element(slot).assign(splat.stochasticSeed);
        });
        // Sorted blending orders back to front by depth or distance;
        // stochastic ordering uses front-to-back depth.
        const center = source.center.add(sortOffset);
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
        // Discard low mantissa bits before storing the key: front keys keep
        // 16 bits and fast keys 24. Projection/depth cache precision is
        // independent of this sorting approximation.
        const shift = N.select(
          front,
          N.uint(16),
          N.select(
            sortMode.equal(N.uint(RADIX_SORT_MODE_IDS.fast)),
            N.uint(8),
            N.uint(0),
          ),
        );
        sortKey.assign(key.shiftRight(shift));
        sortValues.element(mappingIndex).assign(slot);
      });
    });
    keys.element(mappingIndex).assign(sortKey);
  })()
    .compute(1, [WORKGROUP_SIZE])
    .setName(
      eyeCount > 1
        ? `Splat project compact ${eyeCount} eyes`
        : "Splat project compact",
    );
}
