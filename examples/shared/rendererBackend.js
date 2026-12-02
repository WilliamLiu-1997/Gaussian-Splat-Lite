const storageKey = "gsl.examples.rendererBackend";

export function requestedBackend({ useExamplePreference = false } = {}) {
  let value = new URL(location.href).searchParams.get("backend");
  if (value === null && useExamplePreference) {
    try {
      value = localStorage.getItem(storageKey);
    } catch {
      // Use the default when storage is unavailable.
    }
  }
  return value === "webgl" || value === "webgl-fallback" ? value : "webgpu";
}

export function rememberBackend(
  backend,
  { useExamplePreference = false } = {},
) {
  const url = new URL(location.href);
  url.searchParams.set("backend", backend);
  history.replaceState(history.state, "", url);
  if (useExamplePreference) {
    try {
      localStorage.setItem(storageKey, backend);
    } catch {
      // The URL still retains the choice for this page.
    }
  }
}
