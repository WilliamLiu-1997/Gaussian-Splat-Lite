import type * as THREE from "three";
export type Uniforms = Record<string, THREE.IUniform>;
export declare const ORDERING_TEXTURE_WIDTH = 4096;
export declare const SPLATS_PER_ORDERING_ROW: number;
export declare const emptyOrdering: THREE.DataTexture;
export declare const DEFAULT_MIN_ALPHA: number;
export declare function makeViewUniforms(): Uniforms;
export declare function makeAccumulatorUniforms(): Uniforms;
export declare function makeSplatUniforms(): {
  renderSize: {
    value: THREE.Vector2;
  };
  viewportOrigin: {
    value: THREE.Vector2;
  };
  renderOrigin: {
    value: THREE.Vector3;
  };
  near: {
    value: number;
  };
  far: {
    value: number;
  };
  renderToViewQuat: {
    value: THREE.Quaternion;
  };
  renderToViewPos: {
    value: THREE.Vector3;
  };
  renderToViewScale: {
    value: number;
  };
  maxStdDev: {
    value: number;
  };
  minPixelRadius: {
    value: number;
  };
  minAlpha: {
    value: number;
  };
  edgeFade: {
    value: THREE.Vector2;
  };
  blurVariance: { value: THREE.Vector2 };
  preBlurAmount: {
    value: number;
  };
  blurAmount: {
    value: number;
  };
  depthOfField: {
    value: THREE.Vector2;
  };
  clipXY: {
    value: number;
  };
  focalAdjustment: {
    value: number;
  };
  additiveMask: { value: number };
  encodeLinear: {
    value: boolean;
  };
  splatCount: {
    value: number;
  };
  splatLayout: { value: THREE.Vector4 };
  ordering: {
    type: string;
    value: THREE.Texture;
  };
  splats: {
    type: string;
    value: THREE.Texture<unknown, THREE.TextureEventMap>;
  };
  splats2: {
    type: string;
    value: THREE.Texture<unknown, THREE.TextureEventMap>;
  };
  stochasticSeeds: {
    type: string;
    value: THREE.Texture<unknown, THREE.TextureEventMap>;
  };
  stochasticNoise: {
    value: THREE.DataTexture;
  };
  stochasticSample: {
    value: number;
  };
  stochastic: {
    value: boolean;
  };
};
export declare function makeWebGLGenerateUniforms(): Uniforms;
export declare function makeGenerateUniforms(): Uniforms;
export declare function blurVarianceScale(height: number): number;
export declare function updateBlurVariance(uniforms: Uniforms): void;
export declare function resetGenerateTextures(uniforms: Uniforms): boolean;
