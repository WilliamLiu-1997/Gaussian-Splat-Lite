import { packRgbCodes, unpackRgbCodes } from "./AccumulatorCodec.js";
import { WIDE_SUPPORT_GROWTH, wideEdgeFade } from "./ProjectionProgram.js";
import { N } from "./shaderUtils.js";

// Support radii are multiples of 1/1023 of the largest the projection gives.
const RADIUS_STEPS = 1023;
const ALPHA_STEPS = 2047;
// Code 0 is a Gaussian. Wide powers start at 1.0 (code 1) and keep
// nine fraction bits. Restore the tenth half fraction bit as zero.
const POWER_BIAS = (127 << 9) - 1;
const HALF_POWER_BIAS = (15 << 10) - 2;

// Range 0 uses 1/512. HDR ranges 2..7 use unsigned steps of 2^(2*range - 12).
const rgbStepExponent = (range) => range.shiftLeft(1).max(N.uint(3)).add(115);

export const encodeProjectedRgb = N.Fn(([rgb]) => {
  const highest = rgb.x.max(rgb.y).max(rgb.z);
  const range = N.select(
    highest.lessThan(4 - 0.5 / 512),
    N.uint(0),
    N.floatBitsToUint(highest)
      .shiftRight(23)
      .max(N.uint(128))
      .sub(124)
      .shiftRight(1)
      .min(N.uint(7)),
  ).toVar();
  const invStep = N.uintBitsToFloat(
    N.uint(254).sub(rgbStepExponent(range)).shiftLeft(23),
  );
  const codes = N.uvec3(rgb.mul(invStep).add(0.5).min(2047)).toVar();
  return packRgbCodes(codes, range);
}).setLayout({
  name: "gslEncodeProjectedRgb",
  type: "uvec2",
  inputs: [{ name: "rgb", type: "vec3" }],
});

const decodeProjectedRgb = (second) => {
  const range = second.y.shiftRight(1).bitAnd(7);
  const step = N.uintBitsToFloat(rgbStepExponent(range).shiftLeft(23));
  return N.vec3(unpackRgbCodes(second.x, second.y)).mul(step);
};

/**
 * Both axis components as 12-bit sign-magnitude integers in bits 0-23 and
 * their shared 6-bit exponent in bits 24-29: the larger component keeps the
 * 11 significant bits of a half, the smaller one shares its step.
 */
const encodeAxis = N.Fn(([axis]) => {
  const magnitude = axis.abs().toVar();
  const largest = magnitude.x.max(magnitude.y);
  // Values are integers times 2^(exponent - 34).
  // Add half a step before extracting the exponent to include rounding carry (11 significant bits).
  const rounded = N.floatBitsToUint(largest).add(N.uint(0x1000));
  const exponent = N.uint(
    N.int(rounded.shiftRight(23)).sub(103).clamp(0, 63),
  ).toVar();
  const scale = N.uintBitsToFloat(
    N.uint(161).sub(exponent).shiftLeft(23),
  ).toVar();
  const steps = N.uvec2(magnitude.mul(scale).add(0.5).min(2047)).bitOr(
    N.floatBitsToUint(axis).shiftRight(N.uvec2(31)).shiftLeft(N.uvec2(11)),
  );
  return steps.x.bitOr(steps.y.shiftLeft(12)).bitOr(exponent.shiftLeft(24));
}).setLayout({
  name: "gslEncodeProjectedAxis",
  type: "uint",
  inputs: [{ name: "axis", type: "vec2" }],
});

const decodeAxis = (word, exponent) => {
  const codes = N.uvec2(word, word.shiftRight(12)).toVar();
  const scaleBits = exponent.add(N.uint(93)).shiftLeft(23);
  const signs = codes.bitAnd(0x800).shiftLeft(N.uvec2(20));
  const scale = N.uintBitsToFloat(signs.bitOr(N.uvec2(scaleBits)));
  return N.vec2(codes.bitAnd(0x7ff)).mul(scale);
};

const decodeAlpha = (code) => N.float(code).mul(1 / ALPHA_STEPS);
/** The largest support radius, in standard deviations, of either kernel. */
const radiusRange = (maxStdDev, wide) =>
  N.select(wide, maxStdDev.add(4 * WIDE_SUPPORT_GROWTH), maxStdDev);
// Counted down from the top, so that the top code is the range exactly: a
// Gaussian that maxStdDev ends keeps its exact support.
const decodeRadius = (code, range) =>
  range.sub(
    N.float(N.uint(RADIUS_STEPS).sub(code)).mul(range.mul(1 / RADIUS_STEPS)),
  );

/**
 * The squared radius the fragment stage discards beyond. A wide kernel keeps
 * only its high half: the low half carries its edge fade.
 */
const fragmentRadiusSquared = (radius, wide) => {
  const bits = N.floatBitsToUint(radius.mul(radius));
  return N.select(wide, bits.bitAnd(N.uint(0xffff0000)), bits);
};

const packedProjection = N.struct(
  { geometry: "uvec4", kernel: "uint" },
  "GslPackedProjection",
);

/**
 * Shared 24-byte record, geometry and the fragment data it is drawn with:
 *   first.x   NDC center, snorm 2 x 16
 *   first.y   view depth, float32
 *   first.z   major axis (2 x 12), edge fade bits 0-7
 *   first.w   axis exponent (6), axis ratio as a half without its two
 *             high bits (14), alpha (11), edge fade bit 8
 *   second.x  low 32 packed RGB bits (remaining 4 in second.y bits 0-3)
 *   second.y  kernel power (13) from bit 4, bit 17 additive, support radius
 *             (10) from bit 18, edge fade bits 9-12
 * The support radius rounds up for a Gaussian, whose fade ends it before the
 * quad does, and down for a wide kernel, whose fade is recomputed for it and
 * rounds up. Neither grows the drawn kernel.
 */
const encodeProjection = N.Fn((projection) => {
  const { pixelScale, centerRange, minAlpha, maxStdDev } = projection;
  // Round FP32 directly, including carries into the exponent. The maximum
  // power exp(24/e) encodes as 6487, well within 13 bits.
  const roundedPower = N.floatBitsToUint(projection.kernelPower)
    .add(N.uint(0x2000))
    .toVar();
  const kernelPowerCode = roundedPower
    .shiftRight(14)
    .max(N.uint(POWER_BIAS))
    .sub(N.uint(POWER_BIAS))
    .toVar();
  const wide = kernelPowerCode.notEqual(N.uint(0));
  const radius = projection.supportRadius;
  const range = radiusRange(maxStdDev, wide).toVar();
  const radiusSteps = radius.div(range).mul(RADIUS_STEPS);
  const radiusCode = N.uint(
    N.select(wide, radiusSteps.floor(), radiusSteps.ceil()).clamp(
      0,
      RADIUS_STEPS,
    ),
  ).toVar();
  const quantizedRadius = decodeRadius(radiusCode, range).toVar();
  // The axes already span the support radius: keep them in step with it.
  const axisScale = N.select(
    radius.greaterThan(0),
    quantizedRadius.div(radius),
    0,
  ).toVar();
  // The axes are orthogonal before the per-component viewport division.
  const axis = encodeAxis(projection.axis1.mul(pixelScale).mul(axisScale));
  const majorLength = decodeAxis(axis, axis.shiftRight(24)).length();
  const minorLength = projection.axis2.mul(pixelScale).mul(axisScale).length();
  // The ratio stays below 2, where a half's sign and top exponent bit are 0.
  const axisRatio = N.packHalf2x16(
    N.vec2(minorLength.div(majorLength.max(1e-30)).min(1.99), 0),
  );
  // Keep every visible Splat above the cutoff after rounding.
  const alpha = N.uint(
    projection.alpha
      .mul(ALPHA_STEPS)
      .add(0.5)
      .max(minAlpha.mul(ALPHA_STEPS).ceil())
      .min(ALPHA_STEPS),
  ).toVar();
  const edgeFade = N.uint(0).toVar();
  N.If(wide, () => {
    // The fade the drawn kernel needs at the drawn radius.
    const fade = wideEdgeFade(
      decodeAlpha(alpha),
      N.uintBitsToFloat(roundedPower.bitAnd(N.uint(0xffffc000))),
      N.uintBitsToFloat(fragmentRadiusSquared(quantizedRadius, N.bool(true))),
      minAlpha,
    )
      .min(65504)
      .toVar();
    // Round up to 8 mantissa bits.
    const half = N.packHalf2x16(N.vec2(fade, 0)).toVar();
    N.If(N.unpackHalf2x16(half).x.lessThan(fade), () => {
      half.addAssign(N.uint(1));
    });
    edgeFade.assign(half.add(N.uint(3)).shiftRight(2).min(N.uint(0x1eff)));
  });
  const geometry = N.uvec4(
    N.packSnorm2x16(projection.ndc.div(centerRange)),
    N.floatBitsToUint(projection.viewDepth),
    axis.bitAnd(N.uint(0xffffff)).bitOr(edgeFade.shiftLeft(24)),
    axis
      .shiftRight(24)
      .bitOr(axisRatio.shiftLeft(6))
      .bitOr(alpha.shiftLeft(20))
      .bitOr(edgeFade.shiftRight(8).shiftLeft(31)),
  );
  // Leave the low four bits for the color shared by both eyes.
  const kernel = kernelPowerCode
    .shiftLeft(4)
    .bitOr(radiusCode.shiftLeft(18))
    .bitOr(edgeFade.shiftRight(9).shiftLeft(28));
  return packedProjection(geometry, kernel);
}).setLayout({
  name: "gslEncodeProjection",
  type: "GslPackedProjection",
  inputs: [
    { name: "ndc", type: "vec2" },
    { name: "viewDepth", type: "float" },
    { name: "axis1", type: "vec2" },
    { name: "axis2", type: "vec2" },
    { name: "alpha", type: "float" },
    { name: "supportRadius", type: "float" },
    { name: "kernelPower", type: "float" },
    { name: "pixelScale", type: "vec2" },
    { name: "centerRange", type: "float" },
    { name: "minAlpha", type: "float" },
    { name: "maxStdDev", type: "float" },
  ],
});

export function packProjection(
  projection,
  pixelScale,
  centerRange,
  minAlpha,
  maxStdDev,
) {
  const packed = encodeProjection({
    ...projection,
    pixelScale,
    centerRange,
    minAlpha,
    maxStdDev,
  }).toVar();
  return { geometry: packed.get("geometry"), kernel: packed.get("kernel") };
}

/** Decode a projected record and expand the current geometry corner. */
export function unpackProjection(
  first,
  second,
  pixelScale,
  centerRange,
  jitter,
  matrix,
  maxStdDev,
  additiveMask,
) {
  const ndc = N.unpackSnorm2x16(first.x).mul(centerRange).add(jitter);
  const viewZ = N.uintBitsToFloat(first.y).negate();
  const col0 = matrix.element(0);
  const col1 = matrix.element(1);
  const col2 = matrix.element(2);
  const col3 = matrix.element(3);
  const clipW = col2.w.mul(viewZ).add(col3.w).toVar();
  const clipZ = col2.z.mul(viewZ).add(col3.z).toVar();
  // Standard perspective, orthographic and asymmetric XR projections take
  // the fast path. Oblique/custom depth rows also depend on view X/Y.
  N.If(
    N.any(col0.zw.notEqual(N.vec2(0))).or(N.any(col1.zw.notEqual(N.vec2(0)))),
    () => {
      const a = col0.xy.sub(ndc.mul(col0.w));
      const b = col1.xy.sub(ndc.mul(col1.w));
      const rhs = ndc.mul(clipW).sub(col2.xy.mul(viewZ).add(col3.xy));
      const determinant = a.x.mul(b.y).sub(b.x.mul(a.y));
      const xy = N.vec2(
        rhs.x.mul(b.y).sub(b.x.mul(rhs.y)),
        a.x.mul(rhs.y).sub(rhs.x.mul(a.y)),
      )
        .div(determinant)
        .toVar();
      clipW.addAssign(col0.w.mul(xy.x).add(col1.w.mul(xy.y)));
      clipZ.addAssign(col0.z.mul(xy.x).add(col1.z.mul(xy.y)));
    },
  );
  const axis1 = decodeAxis(first.z, first.w.bitAnd(63)).toVar();
  const ratio = N.unpackHalf2x16(first.w.shiftRight(6).bitAnd(0x3fff)).x;
  const axis2 = N.vec2(axis1.y, axis1.x.negate()).mul(ratio);
  const offset = axis1
    .mul(N.positionGeometry.x)
    .add(axis2.mul(N.positionGeometry.y))
    .div(pixelScale);
  const kernelPowerCode = second.y.shiftRight(4).bitAnd(0x1fff).toVar();
  const wide = kernelPowerCode.notEqual(N.uint(0)).toVar();
  const radius = decodeRadius(
    second.y.shiftRight(18).bitAnd(0x3ff),
    radiusRange(maxStdDev, wide),
  ).toVar();
  const edgeFade = first.z
    .shiftRight(24)
    .bitOr(first.w.shiftRight(31).shiftLeft(8))
    .bitOr(second.y.shiftRight(28).shiftLeft(9))
    .shiftLeft(2);
  const rgb = decodeProjectedRgb(second).toVar();
  // The fragment varying: half RGB and kernel power, float32 alpha and
  // squared radius. The alpha sign carries the additive flag and the low
  // half of a wide kernel's radius carries its fade.
  const alphaBits = N.floatBitsToUint(
    decodeAlpha(first.w.shiftRight(20).bitAnd(0x7ff)),
  );
  const packedSplat = N.uvec4(
    N.packHalf2x16(rgb.xy),
    N.packHalf2x16(N.vec2(rgb.z, 0)).bitOr(
      N.select(
        wide,
        kernelPowerCode.shiftLeft(1).add(N.uint(HALF_POWER_BIAS)),
        N.uint(0),
      ).shiftLeft(16),
    ),
    additiveMask
      ? alphaBits.bitOr(second.y.shiftLeft(14).bitAnd(additiveMask))
      : alphaBits,
    fragmentRadiusSquared(radius, wide).bitOr(edgeFade),
  );
  return {
    clipPosition: N.vec4(ndc.add(offset).mul(clipW), clipZ, clipW),
    packedSplat,
    splatUv: N.positionGeometry.xy.mul(radius),
  };
}
