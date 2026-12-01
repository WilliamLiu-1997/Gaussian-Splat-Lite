import { rememberBackend } from "../../shared/rendererBackend.js";

// applyBackend returns the backend the renderer actually initialized.
export function bindBackendSelect(applyBackend) {
  const select = document.querySelector("#backend");
  const reset = document.querySelector("#controls-reset");
  const message = document.querySelector("#backend-message");
  let current;

  async function selectBackend(requested) {
    if (requested === current) return;
    select.disabled = reset.disabled = true;
    try {
      const backend = await applyBackend(requested);
      if (!backend) return;
      if (current) rememberBackend(backend);
      current = backend;
      message.textContent = "WebGPU is unavailable. Using the WebGL2 fallback.";
      message.hidden = requested === backend;
    } catch (error) {
      if (!current) throw error;
      message.textContent = error.message;
      message.hidden = false;
    } finally {
      if (current) select.value = current;
      select.disabled = reset.disabled = false;
    }
  }

  select.addEventListener("change", () => selectBackend(select.value));
  return selectBackend;
}
