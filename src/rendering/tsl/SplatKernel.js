import { Vector4 } from "three";
import { wideEdgeFade } from "./ProjectionProgram.js";
import { N } from "./shaderUtils.js";

export function fragmentParameters(uniforms) {
  // Pack edge fade and minAlpha into one vec4. ANGLE on Metal turns separate
  // members of the uniform block, read per fragment, into markedly slower code.
  const fragmentParamsValue = new Vector4();
  return N.uniform(fragmentParamsValue, "vec4").onObjectUpdate(() => {
    const edgeFade = uniforms.edgeFade.value;
    return fragmentParamsValue.set(
      edgeFade.x,
      edgeFade.y,
      uniforms.minAlpha.value,
      0,
    );
  });
}

export function stochasticValue(noise) {
  return N.float(noise).add(0.5).div(32768);
}

export function splatCoverage(
  vSplat,
  vSplatUv,
  fragmentParams,
  noise,
  signedAlpha = false,
) {
  const z2 = vSplatUv.dot(vSplatUv);
  const outside = z2.greaterThan(N.uintBitsToFloat(vSplat.w));

  const blueKernelPower = N.unpackHalf2x16(vSplat.y);
  const kernelPower = blueKernelPower.y;
  const kernelAlpha = z2.mul(-0.5).exp().toVar();
  const rawAlpha = N.uintBitsToFloat(vSplat.z);
  const peakAlpha = signedAlpha ? rawAlpha.abs() : rawAlpha;
  // A kernel still above minAlpha where its support ends fades to minAlpha
  // there: it is rescaled about its peak. A Gaussian's fade follows from
  // its alpha; a wide kernel carries its own in the low half of its squared
  // radius.
  const fade = N.float(0).toVar();
  N.If(kernelPower.notEqual(0), () => {
    kernelAlpha.assign(
      N.float(1).sub(N.float(1).sub(kernelAlpha).pow(kernelPower)),
    );
    fade.assign(N.unpackHalf2x16(vSplat.w).x);
  }).Else(() => {
    fade.assign(peakAlpha.mul(fragmentParams.x).sub(fragmentParams.y).max(0));
  });
  const alpha = peakAlpha.add(fade).mul(kernelAlpha).sub(fade).toVar();
  const faint = alpha.lessThan(fragmentParams.z);
  if (noise) {
    // Keep noise conversion in the last condition so it can short-circuit.
    outside
      .or(faint)
      .or(stochasticValue(noise).greaterThanEqual(alpha))
      .discard();
  } else {
    N.any(N.bvec2(outside, faint)).discard();
  }
  return { alpha, blue: blueKernelPower.x };
}

export function splatCorner(projected, minAlpha) {
  const ndcOffset = projected.axis1
    .mul(N.positionGeometry.x)
    .add(projected.axis2.mul(N.positionGeometry.y))
    .toVar();
  const radius = projected.supportRadius.toVar();
  const radiusSquared = radius.mul(radius).toVar();
  N.If(projected.kernelPower.notEqual(0), () => {
    // Leave room below the original radius for the half-float fade.
    const high = N.floatBitsToUint(radiusSquared.mul(0.996))
      .bitAnd(N.uint(0xffff0000))
      .toVar();
    const fade = wideEdgeFade(
      projected.rgba.a,
      projected.kernelPower,
      N.uintBitsToFloat(high),
      minAlpha,
    );
    radiusSquared.assign(
      N.uintBitsToFloat(high.bitOr(N.packHalf2x16(N.vec2(fade, 0)))),
    );
    radius.assign(radiusSquared.sqrt());
    ndcOffset.mulAssign(
      N.select(
        projected.supportRadius.greaterThan(0),
        radius.div(projected.supportRadius),
        0,
      ),
    );
  });
  const ndcCenter = projected.clipCenter.xyz.div(projected.clipCenter.w);
  const xy = ndcCenter.xy.add(ndcOffset);
  return { xy, radiusSquared, uv: N.positionGeometry.xy.mul(radius) };
}
