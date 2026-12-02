import { mobileStreamBudgets } from "../../src/loaders/stream/streamOptions.js";

const MIB = 1024 * 1024;
const GIB = 1024 * MIB;

function formatMemoryBudget(value) {
  return value < GIB ? `${value / MIB} MiB` : `${value / GIB} GiB`;
}

export const splatBudgetOption = {
  property: "splatBudget",
  label: "Streaming splat budget",
  description:
    "Splat budget for RAD, SOG and LCC2 streaming. Adjusts detail without reloading.",
  min: 100_000,
  max: 5_000_000,
  step: 100_000,
  defaultValue: mobileStreamBudgets?.splatBudget ?? 2_500_000,
  format: (value) => `${(value / 1_000_000).toFixed(1)}M`,
};

export const radCacheOptions = [
  {
    property: "maxResidentCpuBytes",
    label: "RAD CPU cache budget",
    description:
      "Lower values use less memory but may reduce detail. Reloads RAD while keeping the current view.",
    min: 256 * MIB,
    max: 4 * GIB,
    step: 256 * MIB,
    defaultValue: mobileStreamBudgets?.maxResidentCpuBytes ?? GIB,
    format: formatMemoryBudget,
    commitOnChange: true,
  },
  {
    property: "maxResidentGpuBytes",
    label: "RAD GPU cache budget",
    description:
      "Lower values use less GPU memory but may reduce detail. Reloads RAD while keeping the current view.",
    min: 256 * MIB,
    max: 4 * GIB,
    step: 256 * MIB,
    defaultValue: mobileStreamBudgets?.maxResidentGpuBytes ?? 512 * MIB,
    format: formatMemoryBudget,
    commitOnChange: true,
  },
];

export const splatBudgetModeOption = {
  property: "splatBudgetMode",
  label: "LOD budget mode",
  description:
    "Target fills the budget. Limit keeps distant detail coarse even when budget remains.",
  defaultValue: "target",
  choices: [
    ["target", "Target"],
    ["limit", "Limit"],
  ],
};

export const chunkLodOptions = [
  {
    property: "lodBaseDistance",
    label: "Base LOD distance",
    description:
      "Limit mode only. Higher values retain finer detail farther away. In world units.",
    min: 1,
    max: 1000,
    step: 1,
    defaultValue: 100,
    format: (value) => value.toFixed(0),
  },
  {
    property: "lodMultiplier",
    label: "LOD multiplier",
    description:
      "Distance spacing between LOD levels in both Target and Limit modes.",
    min: 1,
    max: 4,
    step: "any",
    defaultValue: 1.5,
    format: (value) => value.toFixed(3),
  },
];

export const lodBehindPenaltyOption = {
  property: "lodBehindPenalty",
  label: "Behind-camera LOD penalty",
  description:
    "Distance multiplier directly behind the camera. Higher values reduce detail there. At 1×, all directions are treated equally.",
  min: 1,
  max: 20,
  step: 0.1,
  defaultValue: 10,
  format: (value) => `${value.toFixed(1)}×`,
};
