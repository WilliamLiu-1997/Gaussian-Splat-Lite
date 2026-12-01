export function requestedBackend() {
  const value = new URL(location.href).searchParams.get("backend");
  return value === "webgl" || value === "webgl-fallback" ? value : "webgpu";
}

export function rememberBackend(backend) {
  const url = new URL(location.href);
  url.searchParams.set("backend", backend);
  history.replaceState(history.state, "", url);
}
