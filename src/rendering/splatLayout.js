// Keep the logical capacity separate from padding in the final texture row.
export function getSplatCapacity(required, current, limit, shrink) {
  if (shrink) return required;
  if (required <= current) return current;
  const grown = Math.ceil((current * 1.5) / 2048) * 2048;
  return Math.min(limit, Math.max(required, 2048, grown));
}

// Use power-of-two rows for shift addressing and balance them across layers.
export function getSplatTextureSize(count, limits, fixedWidth, views = 1) {
  if (!Number.isSafeInteger(count) || count * views > 0x1_0000_0000) {
    throw new RangeError("Splat entries exceed uint32 addressing");
  }
  const side = limits.maxTextureDimension2D;
  const width =
    fixedWidth ??
    Math.min(
      2 ** Math.floor(Math.log2(side)),
      2 ** Math.ceil(Math.log2(count) / 2),
    );
  const rows = Math.ceil(count / width);
  // Height is per view. All views of a row share one layer.
  const depth = Math.ceil(rows / Math.floor(side / views));
  if (width > side || depth > limits.maxTextureArrayLayers) {
    throw new RangeError("Splat textures exceed the device texture limits");
  }
  const height = Math.ceil(rows / depth);
  return { width, height, depth };
}
