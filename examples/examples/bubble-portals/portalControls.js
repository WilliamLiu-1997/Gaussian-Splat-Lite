import { createRenderOptionsPanel } from "../../shared/renderOptionsPanel.js";
import { splatBudgetOption } from "../../shared/streamOptions.js";

// `handlers` maps each option's property to the function that applies it.
export function createPortalControls(reset, handlers) {
  const panel = createRenderOptionsPanel({
    container: document.querySelector(".options-content"),
    groups: [
      {
        title: "Rendering",
        description: "",
        options: [splatBudgetOption],
      },
      {
        title: "Sound",
        description: "",
        options: [
          {
            property: "sound",
            label: "Sound",
            description: "Footsteps and portal sounds.",
            defaultValue: true,
            falseLabel: "Off",
            trueLabel: "On",
          },
        ],
      },
    ],
    onChange: (property, value) => handlers[property](value),
  });
  reset.addEventListener("click", () => panel.reset());
  return panel;
}
