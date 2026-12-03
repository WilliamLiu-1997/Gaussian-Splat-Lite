import { showModelCredits } from "./modelCredits.js";
import { junkShop, littlestTokyo } from "./models.js";

export function bindModelSelect(onChange, defaultModel = "junk-shop") {
  const requested = new URL(location.href).searchParams.get("model");
  let model =
    requested === "tokyo" || requested === "junk-shop"
      ? requested
      : defaultModel;
  const panel = document.querySelector(".options-panel");
  panel.querySelector(".options-content").insertAdjacentHTML(
    "afterbegin",
    `<fieldset id="example-model" class="model-choices" aria-label="Model">
      <label><input type="radio" name="model" value="junk-shop" ${model === "junk-shop" ? "checked" : ""} />${junkShop.title}</label>
      <label><input type="radio" name="model" value="tokyo" ${model === "tokyo" ? "checked" : ""} />${littlestTokyo.title}</label>
    </fieldset>`,
  );
  const group = panel.querySelector("#example-model");
  const selectedModel = () => (model === "tokyo" ? littlestTokyo : junkShop);
  showModelCredits(selectedModel());
  group.addEventListener("change", async (event) => {
    model = event.target.value;
    const url = new URL(location.href);
    if (model === defaultModel) url.searchParams.delete("model");
    else url.searchParams.set("model", model);
    history.replaceState(history.state, "", url);
    showModelCredits(selectedModel());
    group.disabled = true;
    panel.inert = true;
    try {
      await onChange();
    } finally {
      group.disabled = false;
      panel.inert = false;
    }
  });
  return selectedModel;
}
