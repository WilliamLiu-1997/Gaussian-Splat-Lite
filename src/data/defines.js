// Ordinary sources can exceed this layer height when all rows fit on the device.
export const SPLAT_TEX_WIDTH_BITS = 11;
export const SPLAT_TEX_HEIGHT_BITS = 11;
export const SPLAT_TEX_WIDTH = 1 << SPLAT_TEX_WIDTH_BITS; // 2048
export const SPLAT_TEX_HEIGHT = 1 << SPLAT_TEX_HEIGHT_BITS; // 2048
export const SPLAT_TEX_MIN_HEIGHT = 1;
/** Fixed records per RAD streaming page slot. */
export const RAD_PAGE_SIZE = 65_536;
/** Fixed page slots per RAD pool; keep rad_lod.rs in sync. */
export const RAD_POOL_PAGE_COUNT = 8;
/** Valid block shifts include zero (one opacity per Splat). */
export const SPLAT_BLOCKS_DISABLED = 32;
export const SplatFileType = {
  PLY: "ply",
  SPZ: "spz",
  SOG: "sog",
  RAD: "rad",
};
/** Morton storage records per cached spatial bounds block. */
export const SPLAT_BOUNDS_BLOCK_SIZE = 256;
