import { createRenderOptionsPanel } from "../../shared/renderOptionsPanel.js";
import { splatBudgetOption } from "../../shared/streamOptions.js";

export function createPortalControls(reset, setBudget) {
  const panel = createRenderOptionsPanel({
    container: document.querySelector(".options-content"),
    groups: [
      {
        title: "Rendering",
        description: "",
        options: [splatBudgetOption],
      },
    ],
    onChange: (_, value) => setBudget(value),
  });
  reset.addEventListener("click", () => panel.reset());
  return panel;
}
