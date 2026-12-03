import {
  decodeQuatSmallestThree32,
  encodeQuatSmallestThree32,
} from "./quaternion.js";
import { N } from "./shaderUtils.js";

// Center axes are integers times 2^(exponent - 39): steps of 2^-39 below
// 2^-20, and magnitudes up to 2^43.
const CENTER_EXPONENT_BIAS = 39;
const CENTER_LIMIT = 2 ** 19;
export const MODIFIERS_OFF = 0x200000;
const LN_SCALE_MIN = -20;
const LN_SCALE_STEPS = 4094 / 40;
// Below this a scale is zero, which keeps flat Splats flat.
const LN_SCALE_ZERO = -25;
const RGB_STEPS = 512;
const RGB_BIAS = 1024;

/**
 * Three 20-bit sign-magnitude axes in xyz and their shared 6-bit exponent in
 * w. The largest axis sets the step, 2^-19 of its magnitude at most: finer
 * steps on the smaller axes would not make the position more exact.
 */
const encodeCenter = N.Fn(([center]) => {
  const magnitude = center.abs().toVar();
  const largest = magnitude.x.max(magnitude.y).max(magnitude.z);
  // Not-a-number and out-of-range centers take the largest exponent.
  const exponent = N.uint(
    N.int(N.floatBitsToUint(largest).shiftRight(23)).sub(106).clamp(0, 63),
  ).toVar();
  const scale = N.uintBitsToFloat(
    N.uint(127 + CENTER_EXPONENT_BIAS)
      .sub(exponent)
      .shiftLeft(23),
  ).toVar();
  // Rounding can carry the largest axis into the next exponent.
  N.If(
    largest
      .mul(scale)
      .add(0.5)
      .greaterThanEqual(CENTER_LIMIT)
      .and(exponent.lessThan(N.uint(63))),
    () => {
      exponent.addAssign(N.uint(1));
      scale.mulAssign(0.5);
    },
  );
  const steps = N.uvec3(
    magnitude
      .mul(scale)
      .add(0.5)
      .min(CENTER_LIMIT - 1),
  ).toVar();
  const sign = N.floatBitsToUint(center)
    .shiftRight(N.uvec3(31))
    .shiftLeft(N.uvec3(19));
  return N.uvec4(steps.bitOr(sign), exponent);
}).setLayout({
  name: "gslEncodeCenter",
  type: "uvec4",
  inputs: [{ name: "center", type: "vec3" }],
});

const encodeLnScale = N.Fn(([value]) => {
  const code = N.uint(0).toVar();
  N.If(value.greaterThanEqual(LN_SCALE_ZERO), () => {
    code.assign(
      N.uint(
        value.sub(LN_SCALE_MIN).mul(LN_SCALE_STEPS).add(1.5).clamp(1, 4095),
      ),
    );
  });
  return code;
}).setLayout({
  name: "gslEncodeLnScale",
  type: "uint",
  inputs: [{ name: "value", type: "float" }],
});

/**
 * Three 11-bit channels followed by their shared 3-bit range. Range 0 holds
 * 0..4 in steps of 1/512. Ranges 1 to 7 are signed, in steps of
 * 2^(2 range - 11): 1/512 below 2, then four times coarser per range, up to
 * 8184.
 */
export const encodeRgb = N.Fn(([rgb]) => {
  const range = N.uint(0).toVar();
  const invStep = N.float(RGB_STEPS).toVar();
  const bias = N.float(0).toVar();
  const lowest = rgb.x.min(rgb.y).min(rgb.z);
  const highest = rgb.x.max(rgb.y).max(rgb.z);
  // Written so that not-a-number takes the signed path.
  N.If(
    lowest
      .greaterThanEqual(0)
      .and(highest.lessThan(4 - 0.5 / RGB_STEPS))
      .not(),
    () => {
      const largest = highest.max(lowest.negate());
      range.assign(
        N.floatBitsToUint(largest)
          .shiftRight(23)
          .max(N.uint(126))
          .sub(N.uint(124))
          .shiftRight(1)
          .min(N.uint(7)),
      );
      invStep.assign(
        N.uintBitsToFloat(N.uint(138).sub(range.shiftLeft(1)).shiftLeft(23)),
      );
      bias.assign(RGB_BIAS);
    },
  );
  const codes = N.uvec3(
    rgb.mul(invStep).add(bias).clamp(0, 2047).add(0.5),
  ).toVar();
  return N.uvec2(
    codes.x.bitOr(codes.y.shiftLeft(11)).bitOr(codes.z.shiftLeft(22)),
    codes.z.shiftRight(10).bitOr(range.shiftLeft(1)),
  );
}).setLayout({
  name: "gslEncodeRgb",
  type: "uvec2",
  inputs: [{ name: "rgb", type: "vec3" }],
});

/**
 * Camera-relative 24-byte record shared by the WebGL accumulator and the
 * WebGPU work buffer. `first` holds everything culling reads:
 *   x, y  20-bit center axes x, y and z, then the low 4 exponent bits
 *   z     smallest-three quaternion
 *   w     alpha (11), shape (10), renderer modifiers off (1), center exponent
 *         high (2), ln scale z high (8)
 * `second` holds RGB (3 x 11), the RGB range (3) and ln scales (3 x 12,
 * -20..20).
 * An unused record has zero alpha with renderer modifiers off, so that no
 * modifier can show it.
 */
export function packAccumulator(generated, renderModifiersEnabled) {
  const center = encodeCenter(generated.center).toVar();
  const alphaShape = N.uvec2(
    N.vec2(generated.rgba.a, generated.shapeAmount)
      .clamp(0, 1)
      .mul(N.vec2(2047, 1023))
      .add(0.5),
  );
  const rgb = encodeRgb(generated.rgba.rgb).toVar();
  const lnX = encodeLnScale(generated.lnScales.x);
  const lnY = encodeLnScale(generated.lnScales.y);
  const lnZ = encodeLnScale(generated.lnScales.z).toVar();
  const first = N.uvec4(
    center.x.bitOr(center.y.shiftLeft(20)),
    center.y
      .shiftRight(12)
      .bitOr(center.z.shiftLeft(8))
      .bitOr(center.w.shiftLeft(28)),
    encodeQuatSmallestThree32(generated.quaternion),
    alphaShape.x
      .bitOr(alphaShape.y.shiftLeft(11))
      .bitOr(N.select(renderModifiersEnabled, N.uint(0), N.uint(MODIFIERS_OFF)))
      .bitOr(center.w.shiftRight(4).shiftLeft(22))
      .bitOr(lnZ.shiftRight(4).shiftLeft(24)),
  );
  const second = N.uvec4(
    rgb.x,
    rgb.y
      .bitOr(lnX.shiftLeft(4))
      .bitOr(lnY.shiftLeft(16))
      .bitOr(lnZ.shiftLeft(28)),
    0,
    0,
  );
  return { first, second };
}

export const decodeAccumulatorCenter = N.Fn(([first]) => {
  const axes = N.uvec3(
    first.x,
    first.x.shiftRight(20).bitOr(first.y.shiftLeft(12)),
    first.y.shiftRight(8),
  ).toVar();
  const exponent = first.y
    .shiftRight(28)
    .bitOr(first.w.shiftRight(22).bitAnd(3).shiftLeft(4));
  const scale = N.uintBitsToFloat(
    exponent.add(N.uint(127 - CENTER_EXPONENT_BIAS)).shiftLeft(23),
  );
  return N.vec3(axes.bitAnd(0x7ffff))
    .mul(scale)
    .mul(
      N.vec3(axes.shiftRight(N.uvec3(19)).bitAnd(1))
        .mul(-2)
        .add(1),
    );
}).setLayout({
  name: "gslDecodeAccumulatorCenter",
  type: "vec3",
  inputs: [{ name: "first", type: "uvec4" }],
});

/** Alpha and shape amount. */
export const decodeAccumulatorAlphaShape = N.Fn(([first]) => {
  return N.vec2(
    N.uvec2(first.w, first.w.shiftRight(11)).bitAnd(N.uvec2(0x7ff, 0x3ff)),
  ).mul(N.vec2(1 / 2047, 1 / 1023));
}).setLayout({
  name: "gslDecodeAccumulatorAlphaShape",
  type: "vec2",
  inputs: [{ name: "first", type: "uvec4" }],
});

export const decodeAccumulatorLnScales = N.Fn(([first, second]) => {
  const codes = N.uvec3(
    second.y.shiftRight(4),
    second.y.shiftRight(16),
    second.y.shiftRight(28).bitOr(first.w.shiftRight(24).shiftLeft(4)),
  )
    .bitAnd(0xfff)
    .toVar();
  // Code 0 is a zero scale: a finite value that exp() takes to zero.
  return N.vec3(codes)
    .sub(1)
    .mul(1 / LN_SCALE_STEPS)
    .add(LN_SCALE_MIN)
    .sub(N.vec3(codes.equal(N.uvec3(0))).mul(1000));
}).setLayout({
  name: "gslDecodeAccumulatorLnScales",
  type: "vec3",
  inputs: [
    { name: "first", type: "uvec4" },
    { name: "second", type: "uvec4" },
  ],
});

export const decodeAccumulatorRgb = N.Fn(([second]) => {
  const range = second.y.shiftRight(1).bitAnd(7).toVar();
  const step = N.uintBitsToFloat(
    range.max(N.uint(1)).shiftLeft(1).add(N.uint(116)).shiftLeft(23),
  );
  return N.vec3(
    N.uvec3(
      second.x,
      second.x.shiftRight(11),
      second.x.shiftRight(22).bitOr(second.y.shiftLeft(10)),
    ).bitAnd(0x7ff),
  )
    .sub(N.float(range.min(N.uint(1))).mul(RGB_BIAS))
    .mul(step);
}).setLayout({
  name: "gslDecodeAccumulatorRgb",
  type: "vec3",
  inputs: [{ name: "second", type: "uvec4" }],
});

export const decodeAccumulatorQuaternion = (first) =>
  decodeQuatSmallestThree32(first.z);

export const accumulatorModifiersEnabled = (first) =>
  first.w.bitAnd(MODIFIERS_OFF).equal(0);
