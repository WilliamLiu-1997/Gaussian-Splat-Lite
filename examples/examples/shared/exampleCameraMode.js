import { createCameraModeSelector } from "../../shared/cameraMode.js";

export function createExampleCameraModeSelector(parent, cameraModes = true) {
  const row = document.createElement("div");
  row.className = "example-corner-controls";
  parent.append(row);
  const bindCameraMode = cameraModes
    ? createCameraModeSelector(row)
    : undefined;
  const directory = new URL(".", location.href).pathname.split("/").at(-2);
  row.insertAdjacentHTML(
    "beforeend",
    `
    <a id="example-source" class="corner-button" href="https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/tree/main/examples/examples/${directory}" target="_blank" rel="noopener" aria-label="View source on GitHub" title="View source on GitHub">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
        <path d="m8 6-6 6 6 6m8-12 6 6-6 6" />
      </svg>
    </a>`,
  );
  return bindCameraMode;
}
