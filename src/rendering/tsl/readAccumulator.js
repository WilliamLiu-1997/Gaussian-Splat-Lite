import {
  decodeAccumulatorAlphaShape,
  decodeAccumulatorCenter,
  decodeAccumulatorLnScales,
  decodeAccumulatorQuaternion,
  decodeAccumulatorRgb,
} from "./AccumulatorCodec.js";
import { load2D } from "./shaderUtils.js";

export function readAccumulator(textures, texCoord) {
  const first = load2D(textures.splats, texCoord).toVar();
  const second = load2D(textures.splats2, texCoord);
  const alphaShape = decodeAccumulatorAlphaShape(first);
  // Keep these as expressions so projection decodes each field after its cutoff.
  return {
    alphaShape,
    center: decodeAccumulatorCenter(first),
    lnScales: decodeAccumulatorLnScales(first, second),
    quaternion: decodeAccumulatorQuaternion(first),
    rgb: decodeAccumulatorRgb(second),
  };
}
