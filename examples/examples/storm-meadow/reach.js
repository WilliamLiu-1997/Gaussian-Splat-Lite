/**
 * The opacity of a grass Splat carries its distance from the root along the
 * blade, in metres, as `base + scale * distance`. Its third scale carries the
 * blade length. The modifier replaces both when drawing the grass.
 */
export const reach = { base: 0.12, scale: 0.7, ground: 0.05 };
