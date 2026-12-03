import { rememberBackend } from "../../shared/rendererBackend.js";
import { createToast } from "../../shared/toast.js";

// applyBackend returns the backend the renderer actually initialized.
export function bindBackendSelect(applyBackend) {
  const select = document.querySelector("#backend");
  const modelSelect = document.querySelector("#example-model");
  const reset = document.querySelector("#controls-reset");
  const toast = createToast(document);
  let current;

  async function selectBackend(requested) {
    if (requested === current) {
      rememberBackend(requested, { useExamplePreference: true });
      return;
    }
    select.disabled = reset.disabled = true;
    if (modelSelect) modelSelect.disabled = true;
    try {
      const backend = await applyBackend(requested);
      if (!backend) return;
      if (current) rememberBackend(requested, { useExamplePreference: true });
      current = backend;
      if (requested !== backend)
        toast.show("WebGPU is unavailable. Using the WebGL2 fallback.");
      else toast.hide();
    } catch (error) {
      if (!current) throw error;
      toast.show(error.message);
    } finally {
      if (current) select.value = current;
      select.disabled = reset.disabled = false;
      if (modelSelect) modelSelect.disabled = false;
    }
  }

  select.addEventListener("change", () => selectBackend(select.value));
  return selectBackend;
}
