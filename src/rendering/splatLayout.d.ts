export declare function getSplatCapacity(
  required: number,
  current: number,
  limit: number,
  shrink: boolean,
): number;
export type TextureLimits = {
  maxTextureDimension2D: number;
  maxTextureArrayLayers: number;
};
export declare function getSplatTextureSize(
  count: number,
  limits: TextureLimits,
  fixedWidth?: number,
): {
  width: number;
  height: number;
  depth: number;
};
export {};
