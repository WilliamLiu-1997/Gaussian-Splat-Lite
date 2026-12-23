import { preset as storm } from "../storm-meadow/preset.js";

export const preset = {
  wind: storm.wind,
  splats: 3_000_000,
  highGrass: 1_000_000,
  clouds: 500_000,
  cirrus: 50_000,
  // Metres per cloud-space unit, shared by the splats and their density field.
  cloudScale: 2.6,
  cloudSpan: 15_360,
  cloudCell: 40,
  cloudHeight: 1_920,
  cloudDensityScale: 96,
  motes: 140_000,
  bird: 100_000,
  slipstream: 10_800,
  seeds: 2_500,
  dustSpan: 80,
  bladeStretch: 2,
  ground: 540_000,
  extraSpan: 224,
  horizon: 1792,
};
