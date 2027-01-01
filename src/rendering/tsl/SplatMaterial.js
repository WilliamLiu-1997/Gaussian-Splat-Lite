import * as THREE from "three";
import { NodeMaterial } from "three/webgpu";
import { SPLATS_PER_INSTANCE } from "../SplatGeometry.js";
import { registerStochasticSplatMaterial } from "../StochasticSplatMaterial.js";
import { ORDERING_TEXTURE_WIDTH } from "../uniforms.js";
import { createProjectionProgram } from "./ProjectionProgram.js";
import { readAccumulator } from "./readAccumulator.js";
import {
  fragmentParameters,
  splatCorner,
  splatCoverage,
  stochasticValue,
} from "./SplatKernel.js";
import {
  N,
  cacheTexCoord,
  loadArray,
  textureBinding,
  uniformBinding,
} from "./shaderUtils.js";
import { stochasticCoverage } from "./stochasticCoverage.js";
import { splatViewUniforms } from "./viewUniforms.js";

/**
 * Splat colors and alpha are never negative, so the output skips
 * NodeMaterial's clamp to zero: one max per channel and fragment.
 */
class UnclampedNodeMaterial extends NodeMaterial {
  get blending() {
    return this._blending;
  }

  set blending(value) {
    // NodeBuilder.isOpaque() bakes alpha = 1 into the fragment shader.
    if (
      this.transparent === false &&
      !this.alphaToCoverage &&
      (this._blending === THREE.NormalBlending) !==
        (value === THREE.NormalBlending)
    ) {
      this.needsUpdate = true;
    }
    this._blending = value;
  }

  setupPremultipliedAlpha(builder, outputNode) {
    const color = super.setupPremultipliedAlpha(builder, outputNode);
    if (!this.additiveNode) return color;
    // Keep premultiplied RGB, but let all of the destination color through.
    return N.vec4(color.rgb, N.select(this.additiveNode, 0, color.a));
  }

  setupOutput(builder) {
    return super.setupOutput(builder, N.diffuseColor);
  }
}

function createSplatFragment(
  fragmentParams,
  stochasticNoise,
  vSplatUv,
  coverage,
) {
  // Per-Splat constants share one flat varying: RGB and kernel power as
  // halves, float32 alpha (sign flags additive) and squared support radius. See
  // packSplatVarying and ProjectionCodec.
  const vSplat = N.varyingProperty("uvec4", "gslSplat");
  // Atlas offset: x in bits 0-4, y in 5-9, time in 10-14. See stochasticTileOffset.
  const vStochasticOffset = stochasticNoise
    ? N.varyingProperty("uint", "gslStochasticOffset")
    : null;
  const fragmentNode = N.Fn(() => {
    let noise;
    if (stochasticNoise) {
      // Stagger blocks per Splat, then vary their spatial offset quadratically.
      // The offset stays fixed over time, preserving each pixel's STBN sequence.
      const seedOffset = N.uvec2(
        vStochasticOffset,
        vStochasticOffset.shiftRight(5),
      ).bitAnd(31);
      const pixel = N.uvec2(N.screenCoordinate.xy).add(seedOffset).toVar();
      const tile = pixel.shiftRight(N.uvec2(5)).toVar();
      const shift = tile
        .add(1)
        .mul(tile.add(tile.yx.mul(2)))
        .shiftRight(N.uvec2(1));
      const sample = pixel.add(shift).bitAnd(31).toVar();
      const coord = N.ivec2(
        sample.x,
        sample.y.add(vStochasticOffset.shiftRight(10).mul(32)),
      );
      noise = stochasticNoise.load(coord).r;
    }

    const { alpha, blue } = splatCoverage(
      vSplat,
      vSplatUv,
      fragmentParams,
      coverage ? undefined : noise,
      !stochasticNoise,
    );
    if (coverage) coverage(alpha, stochasticValue(noise));

    // Decode color only after the fragment survives coverage tests.
    return N.vec4(
      N.unpackHalf2x16(vSplat.x),
      blue,
      stochasticNoise ? 1 : alpha,
    );
  })();
  return {
    vSplat,
    vStochasticOffset,
    fragmentNode,
  };
}
// Keep XY fixed while advancing the STBN time axis. Independent per-Splat XYZ
// offsets decorrelate overlapping coverage tests without translating the field.
const stochasticTileOffset = N.Fn(([hash, sampleIndex, viewportOrigin]) => {
  const origin = N.uvec2(viewportOrigin);
  const x = hash.sub(origin.x);
  const y = hash.shiftRight(5).sub(origin.y);
  const phase = hash.shiftRight(10).add(sampleIndex).bitAnd(31);
  return x
    .bitAnd(31)
    .bitOr(y.bitAnd(31).shiftLeft(5))
    .bitOr(phase.shiftLeft(10));
}).setLayout({
  name: "gslStochasticTileOffset",
  type: "uint",
  inputs: [
    { name: "hash", type: "uint" },
    { name: "sampleIndex", type: "uint" },
    { name: "viewportOrigin", type: "vec2" },
  ],
});
// Half RGB saturates at its largest finite value instead of overflowing after
// sRGB linearization. Source alpha keeps float32 bits, but half kernel power
// can still change the final coverage of wide kernels. The squared support
// radius passes bit for bit: a wide kernel's low half is its edge fade.
const packSplatVarying = N.Fn(([rgba, supportRadiusSquared, kernelPower]) => {
  const rgb = rgba.rgb.min(65504);
  return N.uvec4(
    N.packHalf2x16(rgb.xy),
    N.packHalf2x16(N.vec2(rgb.z, kernelPower)),
    N.floatBitsToUint(rgba.a),
    N.floatBitsToUint(supportRadiusSquared),
  );
}).setLayout({
  name: "gslPackSplatVarying",
  type: "uvec4",
  inputs: [
    { name: "rgba", type: "vec4" },
    { name: "supportRadiusSquared", type: "float" },
    { name: "kernelPower", type: "float" },
  ],
});
/**
 * Sorted and stochastic variants compile separate graphs, so sorted drawing
 * carries no coverage varyings, seed loads or mode branches.
 */
export function createSplatNodeMaterial({
  uniforms,
  vertexData,
  premultipliedAlpha,
  transparent,
  depthTest,
  depthWrite,
  stochastic,
}) {
  const fragmentParams = fragmentParameters(uniforms);
  const encodeLinear = uniformBinding(uniforms, "encodeLinear", "bool");
  const stochasticSample = stochastic
    ? uniformBinding(uniforms, "stochasticSample", "uint")
    : null;
  // Accumulator textures are only read without a projection cache.
  const accumulator = vertexData
    ? null
    : {
        ordering: textureBinding(uniforms, "ordering", true),
        splats: textureBinding(uniforms, "splats"),
        splats2: textureBinding(uniforms, "splats2"),
        seeds: stochastic ? textureBinding(uniforms, "stochasticSeeds") : null,
      };
  const stochasticNoise = stochastic
    ? textureBinding(uniforms, "stochasticNoise", true)
    : null;
  // All corners share clip-space w. WebGL2 lacks noperspective interpolation.
  const vSplatUv = vertexData
    ? N.varying(N.vec2(0), "gslSplatUv").setInterpolation("linear")
    : N.varyingProperty("vec2", "gslSplatUv");
  const fragment = (coverage) =>
    createSplatFragment(fragmentParams, stochasticNoise, vSplatUv, coverage);
  const { vSplat, vStochasticOffset, fragmentNode } = fragment();

  function assignVaryings(packed, { splatUv, stochasticSeed, viewportOrigin }) {
    vSplat.assign(packed);
    vSplatUv.assign(splatUv);
    if (vStochasticOffset && stochasticSample && stochasticSeed) {
      vStochasticOffset.assign(
        stochasticTileOffset(stochasticSeed, stochasticSample, viewportOrigin),
      );
    }
  }

  function buildVertex(builder) {
    const camera = builder.camera;
    if (vertexData) {
      const data = vertexData(camera, stochastic);
      const packed = data.packedSplat.toVar();
      // Keep cached half RGB and float32 alpha/radius bits intact. Only color
      // conversion needs to unpack RGB; ordinary draws forward the packed data.
      N.If(encodeLinear, () => {
        const rg = N.unpackHalf2x16(packed.x);
        const bk = N.unpackHalf2x16(packed.y);
        const rgb = N.sRGBTransferEOTF(N.vec3(rg, bk.x)).min(65504).toVar();
        packed.x.assign(N.packHalf2x16(rgb.rg));
        packed.y.assign(
          packed.y
            .bitAnd(N.uint(0xffff0000))
            .bitOr(N.packHalf2x16(N.vec2(rgb.b, 0))),
        );
      });
      assignVaryings(packed, data);
      return data.clipPosition;
    }
    const clipPosition = N.vec4(0, 0, 2, 1).toVar();
    vSplat.assign(N.uvec4(0));
    vSplatUv.assign(N.vec2(0));
    vStochasticOffset?.assign(N.uint(0));
    const assignVertexData = (data) => {
      const rgba = data.rgba.toVar();
      // Projection supplies source RGB; this material applies encodeLinear.
      // RGB is constant across the quad, so decode its color space once
      // per vertex rather than for every covered fragment.
      N.If(encodeLinear, () => {
        rgba.rgb.assign(N.sRGBTransferEOTF(rgba.rgb));
      });
      clipPosition.assign(data.clipPosition);
      const packed = packSplatVarying(
        rgba,
        data.supportRadiusSquared,
        data.kernelPower,
      ).toVar();
      if (!stochastic) {
        const mask = uniformBinding(uniforms, "additiveMask", "uint");
        packed.z.bitOrAssign(data.flags.shiftLeft(10).bitAnd(mask));
      }
      assignVaryings(packed, data);
    };
    const view = splatViewUniforms(uniforms, camera);
    const { project } = createProjectionProgram(uniforms);
    const index = N.uint(N.instanceIndex)
      .mul(SPLATS_PER_INSTANCE)
      .add(N.uint(N.positionGeometry.z))
      .toVar();
    const splatIndex = N.uint(0xffffffff).toVar();
    // Every view, including both WebXR eyes, draws the one shared order.
    N.If(index.lessThan(uniformBinding(uniforms, "splatCount", "uint")), () => {
      const texel = index.shiftRight(2);
      const coord = N.ivec2(
        texel.mod(ORDERING_TEXTURE_WIDTH),
        texel.div(N.uint(ORDERING_TEXTURE_WIDTH)),
      );
      splatIndex.assign(
        accumulator.ordering.load(coord).element(index.bitAnd(3)),
      );
    });
    N.If(splatIndex.notEqual(N.uint(0xffffffff)), () => {
      const layout = uniformBinding(uniforms, "splatLayout", "uvec4");
      const texCoord = cacheTexCoord(splatIndex, layout).toVar();
      const source = readAccumulator(accumulator, texCoord);
      const projected = project(view, source);
      N.If(projected.valid, () => {
        const { xy, uv, radiusSquared } = splatCorner(
          projected,
          fragmentParams.z,
        );
        assignVertexData({
          clipPosition: N.vec4(
            xy.mul(projected.clipCenter.w),
            projected.clipCenter.zw,
          ),
          rgba: projected.rgba,
          flags: source.flags,
          splatUv: uv,
          // Only the low 15 bits of the packed depth feed the atlas offset.
          stochasticSeed: accumulator.seeds
            ? loadArray(accumulator.seeds, texCoord).r
            : undefined,
          supportRadiusSquared: radiusSquared,
          kernelPower: projected.kernelPower,
          viewportOrigin: view.viewportOrigin,
        });
      });
    });
    return clipPosition;
  }
  const material = Object.assign(new UnclampedNodeMaterial(), {
    uniforms,
    vertexNode: N.Fn(buildVertex)(),
    additiveNode: stochastic
      ? null
      : vSplat.z.greaterThanEqual(N.uint(0x80000000)),
    colorNode: fragmentNode,
    // SplatMesh.opacity is applied during generation, as in the WebGL material.
    opacityNode: N.float(1),
    premultipliedAlpha,
    transparent,
    depthTest,
    depthWrite,
    side: THREE.FrontSide,
    allowOverride: false,
    fog: false,
    toneMapped: false,
  });
  if (stochastic) {
    registerStochasticSplatMaterial(material, () =>
      Object.assign(material.clone(), {
        uniforms: material.uniforms,
        colorNode: fragment(stochasticCoverage).fragmentNode,
      }),
    );
  }
  return material;
}
