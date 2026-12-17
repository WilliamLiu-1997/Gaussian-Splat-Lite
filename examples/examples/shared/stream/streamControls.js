import { createRenderOptionsPanel } from "../../../shared/renderOptionsPanel.js";
import {
  chunkLodOptions,
  lodBehindPenaltyOption,
  radCacheOptions,
  splatBudgetModeOption,
  splatBudgetOption,
} from "../../../shared/streamOptions.js";

export function createStreamControls(isRad, resetButton, onChange) {
  const container = document.querySelector(".options-content");
  container.insertAdjacentHTML(
    "afterbegin",
    `<section class="option-group">
      <div class="option-group-heading"><h3>Performance &amp; diagnostics</h3></div>
      <div class="option-row">
        <div class="option-copy"><label for="backend">Renderer</label></div>
        <div class="option-control">
          <select class="select-input" id="backend" disabled>
            <option value="webgpu">WebGPU</option>
            <option value="webgl-fallback">WebGPU (WebGL2 fallback)</option>
            <option value="webgl">WebGLRenderer</option>
          </select>
        </div>
      </div>
    </section>`,
  );
  const options = [
    splatBudgetOption,
    ...(isRad
      ? radCacheOptions
      : [
          { ...splatBudgetModeOption, defaultValue: "limit" },
          ...chunkLodOptions(1.5),
        ]),
    lodBehindPenaltyOption,
  ];
  const panel = createRenderOptionsPanel({
    container,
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
  return {
    initializeDefaults: panel.initializeDefaults,
    readOptions() {
      return Object.fromEntries(
        options.map(({ property }) => [
          property,
          panel.getOptionValue(property),
        ]),
      );
    },
  };
}
