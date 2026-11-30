const storageKey = "gsl.examples.performance";

export function bindPerformanceMode(onChange) {
  const row = document.querySelector("#backend").closest(".option-row");
  row.insertAdjacentHTML(
    "afterend",
    `<div class="option-row option-row-toggle">
      <div class="option-copy"><label for="performance-mode">Performance Mode</label></div>
      <div class="option-control">
        <output class="toggle-value" for="performance-mode">Off</output>
        <input class="toggle-input" id="performance-mode" type="checkbox" role="switch" />
        <label class="toggle-track" for="performance-mode" aria-hidden="true"></label>
      </div>
    </div>`,
  );
  const input = document.querySelector("#performance-mode");
  const output = document.querySelector('output[for="performance-mode"]');
  try {
    input.checked = localStorage.getItem(storageKey) === "true";
  } catch {
    // Keep the default when storage is unavailable.
  }
  output.value = input.checked ? "On" : "Off";

  function apply() {
    output.value = input.checked ? "On" : "Off";
    onChange(input.checked);
    try {
      localStorage.setItem(storageKey, String(input.checked));
    } catch {
      // The setting still applies for this session.
    }
  }
  input.addEventListener("change", apply);
  document.querySelector("#controls-reset").addEventListener("click", () => {
    input.checked = false;
    apply();
  });
  return input;
}
