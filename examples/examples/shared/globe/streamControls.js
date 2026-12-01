import { createRenderOptionsPanel } from "../../../shared/renderOptionsPanel.js";
import {
  chunkLodOptions,
  radCacheOptions,
  splatBudgetModeOption,
  splatBudgetOption,
} from "../../../shared/streamOptions.js";

export function createStreamControls(isRad, resetButton, onChange) {
  const options = [
    splatBudgetOption,
    ...(isRad
      ? radCacheOptions
      : [
          { ...splatBudgetModeOption, defaultValue: "limit" },
          ...chunkLodOptions,
        ]),
  ];
  const panel = createRenderOptionsPanel({
    container: document.querySelector(".options-content"),
    groups: [
      {
        title: "Streaming",
        description: "Adjust detail as you explore the scan.",
        options,
      },
    ],
    onChange,
    syncDependencies(getValue, setHidden) {
      if (!isRad)
        setHidden("lodBaseDistance", getValue("splatBudgetMode") !== "limit");
    },
  });
  resetButton.addEventListener("click", () => panel.reset());
  return () =>
    Object.fromEntries(
      options.map(({ property }) => [property, panel.getValue(property)]),
    );
}
