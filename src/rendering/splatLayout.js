// Keep the logical capacity separate from padding in the final texture row.
export function getSplatCapacity(required, current, limit, shrink) {
  if (shrink) return required;
  if (required <= current) return current;
  const grown = Math.ceil((current * 1.5) / 2048) * 2048;
  return Math.min(limit, Math.max(required, 2048, grown));
}

// Round near-square caches to rows instead of source-data layers. Power-of-two
// widths keep addressing cheap; balance array layers beyond a single plane.
export function getSplatTextureSize(count, limits) {
  if (!Number.isSafeInteger(count) || count > 0x1_0000_0000) {
    throw new RangeError("Splat entries exceed uint32 addressing");
  }
  const side = limits.maxTextureDimension2D;
  const maxWidth = 2 ** Math.floor(Math.log2(side));
  const depth = Math.ceil(count / (maxWidth * side));
  if (depth > limits.maxTextureArrayLayers) {
    throw new RangeError("Splat textures exceed the device texture limits");
  }
  const perLayer = Math.ceil(count / depth);
  const width = Math.min(
    maxWidth,
    2 ** Math.ceil(Math.log2(Math.ceil(Math.sqrt(perLayer)))),
  );
  const height = Math.ceil(perLayer / width);
  return { width, height, depth };
}
