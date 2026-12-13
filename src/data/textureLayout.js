import * as THREE from "three";
import {
  SPLAT_TEX_HEIGHT,
  SPLAT_TEX_MIN_HEIGHT,
  SPLAT_TEX_WIDTH,
} from "./defines.js";
/** Permanently release an owned data texture, including CPU data retained by cached bindings. */
export function disposeDataTexture(texture) {
  texture.dispose();
  texture.image.data = null;
}
// Keep rows compact for small sources and power-of-two layers for large ones.
// 256 layers is the WebGL2 minimum; larger devices need no special layout.
export function getTextureSize(numSplats, maxLayers = 256) {
  const width = SPLAT_TEX_WIDTH;
  const rows = Math.ceil(Math.max(1, numSplats) / width);
  const height =
    rows <= SPLAT_TEX_HEIGHT
      ? Math.max(SPLAT_TEX_MIN_HEIGHT, rows)
      : Math.min(
          SPLAT_TEX_HEIGHT,
          2 ** Math.ceil(Math.log2(Math.ceil(rows / maxLayers))),
        );
  const depth = Math.ceil(Math.max(1, numSplats) / (width * height));
  return { width, height, depth, maxSplats: width * height * depth };
}
// TSL uses the bound texture's channel count when generating shader code.
function emptyTexture(format, channels) {
  const texture = new THREE.DataTexture(
    new Uint32Array(channels),
    1,
    1,
    format,
    THREE.UnsignedIntType,
  );
  texture.needsUpdate = true;
  return texture;
}
export const emptyUintTexture = /* @__PURE__ */ emptyTexture(
  THREE.RGBAIntegerFormat,
  4,
);
export const emptySplatTexture2 = /* @__PURE__ */ emptyTexture(
  THREE.RGIntegerFormat,
  2,
);
export const emptySeedTexture = /* @__PURE__ */ emptyTexture(
  THREE.RedIntegerFormat,
  1,
);
export const emptySplatTexture = /* @__PURE__ */ (() => {
  const texture = new THREE.DataArrayTexture(
    new Uint32Array(SPLAT_TEX_WIDTH * SPLAT_TEX_MIN_HEIGHT * 4),
    SPLAT_TEX_WIDTH,
    SPLAT_TEX_MIN_HEIGHT,
    1,
  );
  texture.format = THREE.RGBAIntegerFormat;
  texture.type = THREE.UnsignedIntType;
  texture.needsUpdate = true;
  return texture;
})();
