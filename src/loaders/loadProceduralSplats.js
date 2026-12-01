import { encode_procedural_splats } from "gaussian-splat-rs";
import { createSplatTextureArrays } from "../data/splatData.js";
import { getTextureSize } from "../data/textureLayout.js";
import { wasmCall } from "../runtime/wasmCall.js";
import { reorderSplats } from "./morton.js";

const empty = new Float32Array(0);

// Limit scratch copies across the WASM boundary independently of model size.
export function loadProceduralSplats({
  centers,
  scales,
  colors,
  quaternions,
  opacities,
}) {
  const numSplats = centers.length / 3;
  const splatArrays = createSplatTextureArrays(
    getTextureSize(numSplats).maxSplats,
    0,
  );
  const batchSize = 65536;
  for (let start = 0; start < numSplats; start += batchSize) {
    const end = Math.min(start + batchSize, numSplats);
    const batch = (array, stride) =>
      array?.subarray(start * stride, end * stride) ?? empty;
    wasmCall(() =>
      encode_procedural_splats(
        batch(centers, 3),
        batch(scales, 3),
        batch(colors, 3),
        batch(quaternions, 4),
        batch(opacities, 1),
        batch(splatArrays[0], 4),
        batch(splatArrays[1], 4),
      ),
    );
  }
  const data = { numSplats, splatArrays, extra: {} };
  reorderSplats(data, {
    sortCenterBuffer:
      centers.byteLength === centers.buffer.byteLength ? centers : undefined,
  });
  return data;
}
