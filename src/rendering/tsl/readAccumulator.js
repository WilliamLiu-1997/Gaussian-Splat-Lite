import {
  decodeAccumulatorAlphaShape,
  decodeAccumulatorCenter,
  decodeAccumulatorLnScales,
  decodeAccumulatorQuaternion,
  decodeAccumulatorRgb,
} from "./AccumulatorCodec.js";
import { loadArray } from "./shaderUtils.js";

export function readAccumulator(textures, texCoord) {
  const first = loadArray(textures.splats, texCoord).toVar();
  const second = loadArray(textures.splats2, texCoord);
  const alphaShape = decodeAccumulatorAlphaShape(first);
  // Keep these as expressions so projection decodes each field after its cutoff.
  return {
    alphaShape,
    flags: first.w,
    center: decodeAccumulatorCenter(first),
    lnScales: decodeAccumulatorLnScales(first),
    quaternion: decodeAccumulatorQuaternion(second),
    rgb: decodeAccumulatorRgb(first, second),
  };
}
