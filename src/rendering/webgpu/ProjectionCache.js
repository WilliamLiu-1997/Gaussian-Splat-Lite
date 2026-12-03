import { packProjection, unpackProjection } from "../tsl/ProjectionCodec.js";
import { N, loadArray, uintTexture } from "../tsl/shaderUtils.js";
import { SplatStorage, store } from "./SplatStorage.js";

/** Screen-space records, 24 bytes per slot and eye. */
export class ProjectionCache extends SplatStorage {
  // Write only the compact slots that passed visibility.
  write(index, projection, ndc, pixelScale, centerRange, minAlpha, maxStdDev) {
    const coord = this.coord(index);
    const { first, second } = packProjection(
      projection,
      ndc,
      pixelScale,
      centerRange,
      minAlpha,
      maxStdDev,
    );
    store(this.textures[0], coord, first);
    store(this.textures[1], coord, second);
  }

  /**
   * A shared WebXR slot another eye draws: a transparent record whose
   * corners collapse to one point, behind a perspective camera.
   */
  writeHidden(index) {
    const coord = this.coord(index);
    store(
      this.textures[0],
      coord,
      N.uvec4(0, N.floatBitsToUint(N.float(-1)), 0, 0),
    );
    store(this.textures[1], coord, N.uvec4(0));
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
