import * as THREE from "three";
import {
  SPLAT_BLOCKS_DISABLED,
  SPLAT_TEX_HEIGHT_BITS,
  SPLAT_TEX_WIDTH_BITS,
} from "../data/defines.js";
import {
  emptySeedTexture,
  emptySplatTexture,
  emptySplatTexture2,
} from "../data/textureLayout.js";
import { SplatEditTexture } from "../scene/SplatEdit.js";
import { createBlueNoiseTexture } from "./blueNoise.js";
export const ORDERING_TEXTURE_WIDTH = 4096;
export const SPLATS_PER_ORDERING_ROW = ORDERING_TEXTURE_WIDTH * 4;
export const emptyOrdering = new THREE.DataTexture(
  new Uint32Array(SPLATS_PER_ORDERING_ROW),
  ORDERING_TEXTURE_WIDTH,
  1,
  THREE.RGBAIntegerFormat,
  THREE.UnsignedIntType,
);
emptyOrdering.needsUpdate = true;
export const DEFAULT_MIN_ALPHA = 0.5 / 255;
export function makeViewUniforms() {
  return {
    // Size of render viewport in pixels
    renderSize: { value: new THREE.Vector2() },
    viewportOrigin: { value: new THREE.Vector2() },
    // Near and far plane distances
    near: { value: 0.1 },
    far: { value: 1000.0 },
    // SplatAccumulator to view transformation quaternion
    renderToViewQuat: { value: new THREE.Quaternion() },
    // SplatAccumulator to view transformation translation
    renderToViewPos: { value: new THREE.Vector3() },
    // SplatAccumulator to view transformation uniform scale
    renderToViewScale: { value: 1 },
    // Maximum distance (in stddevs) from Gsplat center to render
    maxStdDev: { value: 1.0 },
    // Minimum pixel radius for splat rendering
    minPixelRadius: { value: 1.0 },
    // Minimum alpha value for splat rendering
    minAlpha: { value: DEFAULT_MIN_ALPHA },
    // Scale and offset from a Gaussian's alpha to its edge fade, which takes
    // the alpha maxStdDev would cut it off at down to minAlpha
    edgeFade: { value: new THREE.Vector2() },
    // Add to projected 2D splat covariance diagonal (thickens and brightens)
    blurVariance: { value: new THREE.Vector2(0.3, 0) },
    preBlurAmount: { value: 0.3 },
    // Add to 2D splat covariance diagonal and adjust opacity (anti-aliasing)
    blurAmount: { value: 0.0 },
    // World-space focus distance and aperture standard deviation / focus distance.
    depthOfField: { value: new THREE.Vector2() },
    // Clip Gsplats that are clipXY times beyond the +-1 frustum bounds
    clipXY: { value: 1.25 },
    // Debug renderSize scale factor
    focalAdjustment: { value: 2.0 },
  };
}

export function makeAccumulatorUniforms() {
  return {
    renderOrigin: { value: new THREE.Vector3() },
    // Exact draw count; the final instance may contain unused quads.
    splatCount: { value: 0 },
    // Width, height, layer count and row shift for the WebGL accumulator.
    splatLayout: { value: new THREE.Vector4() },
    // Gsplat collection to render
    splats: { type: "t", value: emptySplatTexture },
    splats2: { type: "t", value: emptySplatTexture2 },
    stochasticSeeds: { type: "t", value: emptySeedTexture },
  };
}

export function makeSplatUniforms() {
  return {
    ...makeViewUniforms(),
    ...makeAccumulatorUniforms(),
    // Resolved from GaussianSplatRenderer.encodeLinear or the active blend space.
    encodeLinear: { value: false },
    additiveMask: { value: 0 },
    ordering: { type: "t", value: emptyOrdering },
    stochasticNoise: { value: createBlueNoiseTexture() },
    stochasticSample: { value: 0 },
    // Manual stochastic transparency
    stochastic: { value: false },
  };
}
export function makeWebGLGenerateUniforms() {
  return {
    ...makeGenerateUniforms(),
    sortDirection: { value: new THREE.Vector3() },
    sortRadial: { value: false },
  };
}
export function makeGenerateUniforms() {
  return {
    modifierParameters: { value: null },
    renderOrigin: { value: new THREE.Vector3() },
    targetBase: { value: 0 },
    targetCount: { value: 0 },
    // Stable mesh identity, independent of accumulator layout and visibility.
    stochasticSeedBase: { value: 0 },
    sourceSplats: { value: emptySplatTexture },
    sourceSplats2: { value: emptySplatTexture },
    sourceLayerBits: { value: SPLAT_TEX_WIDTH_BITS + SPLAT_TEX_HEIGHT_BITS },
    // Precompute masks on the CPU: ANGLE/D3D11 can miscompile dynamic shifts
    // used to construct a mask, leaving layer bits in the texture Y coordinate.
    sourceLayerMask: {
      value: (1 << (SPLAT_TEX_WIDTH_BITS + SPLAT_TEX_HEIGHT_BITS)) - 1,
    },
    sourceBlockBits: { value: SPLAT_BLOCKS_DISABLED },
    sourcePackedGroups: { value: false },
    sourceBlocks: { value: emptySplatTexture },
    sourceOpacities: { value: emptySplatTexture },
    // Sequential, explicit, or compact region indices.
    sourceIndexMode: { value: 0 },
    sourceIndices: { value: emptySplatTexture },
    numSh: { value: 0 },
    shPaletteStride: { value: 0 },
    // Direct SH uses Y/Z offsets for planes 1 and 2. Palettes use masks and bit counts.
    shLayout: { value: new THREE.Vector4() },
    shBlock0Texture: { value: emptySplatTexture },
    shBlock1Texture: { value: emptySplatTexture },
    objectBasis: { value: new THREE.Matrix3() },
    objectOffset: { value: new THREE.Vector3() },
    objectLnScale: { value: new THREE.Vector3() },
    objectQuaternion: { value: new THREE.Quaternion() },
    objectReflected: { value: false },
    additive: { value: 0 },
    recolor: { value: new THREE.Vector4(1, 1, 1, 1) },
    blindTexture: { value: emptySplatTexture },
    blindStride: { value: 0 },
    blindLayerBits: { value: 11 },
    blindLayerMask: { value: 2047 },
    numEdits: { value: 0 },
    editTexture: { value: SplatEditTexture.emptyTexture },
  };
}

const emptyTextures = Object.entries(makeGenerateUniforms()).filter(
  ([, uniform]) => uniform.value?.isTexture,
);

/** Drop references to the last mesh's textures before warmup or reuse. */
// Blur amounts are variances at a 1080-pixel viewport height.
export function blurVarianceScale(height) {
  return (height / 1080) ** 2;
}

export function updateBlurVariance(uniforms) {
  const scale = blurVarianceScale(uniforms.renderSize.value.y);
  uniforms.blurVariance.value.set(
    uniforms.preBlurAmount.value * scale,
    uniforms.blurAmount.value * scale,
  );
}

export function resetGenerateTextures(uniforms) {
  let changed = false;
  for (const [name, { value }] of emptyTextures) {
    if (uniforms[name].value === value) continue;
    uniforms[name].value = value;
    changed = true;
  }
  return changed;
}
