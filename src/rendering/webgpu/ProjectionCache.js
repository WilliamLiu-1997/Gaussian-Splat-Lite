import { unpackProjection } from "../tsl/ProjectionCodec.js";
import { N, loadArray, uintTexture } from "../tsl/shaderUtils.js";
import { SplatStorage, store } from "./SplatStorage.js";

/** Screen-space records, 24 bytes per slot and eye. */
export class ProjectionCache extends SplatStorage {
  constructor() {
    super();
    this.textures[0].name = "SplatProjection.dataA";
    this.textures[1].name = "SplatProjection.dataB";
  }

  // Write only the compact slots that passed visibility.
  write(index, { geometry, kernel }, rgb) {
    const coord = this.coord(index);
    const second = N.uvec4(rgb.x, rgb.y.bitOr(kernel), 0, 0);
    store(this.textures[0], coord, geometry);
    store(this.textures[1], coord, second);
  }

  // Call inside the per-eye visible-count guard. No cache loads precede it.
  read(
    index,
    pixelScale,
    centerRange,
    /** NDC translation from the cached projection to the drawn one. */
    jitter,
    /** Projection of the drawn eye. */
    matrix,
    maxStdDev,
  ) {
    const coord = this.coord(index);
    const first = loadArray(uintTexture(this.textures[0]), coord).toVar();
    const second = loadArray(uintTexture(this.textures[1]), coord).toVar();
    return unpackProjection(
      first,
      second,
      pixelScale,
      centerRange,
      jitter,
      matrix,
      maxStdDev,
    );
  }
}
