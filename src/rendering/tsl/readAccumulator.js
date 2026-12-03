import {
  accumulatorModifiersEnabled,
  decodeAccumulatorAlphaShape,
  decodeAccumulatorCenter,
  decodeAccumulatorLnScales,
  decodeAccumulatorQuaternion,
  decodeAccumulatorRgb,
} from "./AccumulatorCodec.js";
import { N, loadArray } from "./shaderUtils.js";

export function readAccumulator(textures, texCoord, modify, useSeed) {
  const first = loadArray(textures.splats, texCoord).toVar();
  const texel = loadArray(textures.splats2, texCoord);
  const second = modify ? texel.toVar() : texel;
  const alphaShape = decodeAccumulatorAlphaShape(first);
  // Keep these as expressions so projection decodes each field after its cutoff.
  const decoded = {
    alphaShape,
    center: decodeAccumulatorCenter(first),
    lnScales: decodeAccumulatorLnScales(first, second),
    quaternion: decodeAccumulatorQuaternion(first),
    rgb: decodeAccumulatorRgb(second),
  };
  if (!modify) return decoded;

  const source = {
    center: decoded.center.toVar(),
    lnScales: decoded.lnScales.toVar(),
    quaternion: decoded.quaternion.toVar(),
    rgba: N.vec4(decoded.rgb, alphaShape.x).toVar(),
  };
  // Unused records are written with renderer modifiers off.
  N.If(accumulatorModifiersEnabled(first), () => {
    modify(source, useSeed ? loadArray(textures.seeds, texCoord).r : N.uint(0));
  });
  return {
    center: source.center,
    lnScales: source.lnScales,
    quaternion: source.quaternion.normalize(),
    rgb: source.rgba.rgb,
    alphaShape: N.vec2(source.rgba.a, alphaShape.y).clamp(0, 1),
  };
}
