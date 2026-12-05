import { createCameraHelp } from "../../shared/cameraHelp.js";
import { showFileMeta } from "../../shared/fileMeta.js";
import { createLoadingProgress } from "../../shared/loadingPanel.js";
import { createPerformanceStats } from "../../shared/performanceStats.js";
import { bindControlsPopover, controlsExpanded } from "./controlsPreference.js";
import { createExampleCameraModeSelector } from "./exampleCameraMode.js";

const markup = `
    <main id="viewport"></main>
    <header class="example-header">
      <div class="toolbar-actions">
        <button
          id="performance-stats"
          class="performance-stats"
          type="button"
          aria-expanded="false"
          aria-controls="performance-tooltip"
          aria-describedby="performance-tooltip"
          aria-label="Performance metrics"
        >
          <span class="performance-stat">
            <output id="performance-fps">—</output>
            <small>FPS</small>
          </span>
          <span class="performance-stat performance-stat-heap">
            <output id="performance-heap">—</output>
            <small>JS heap</small>
          </span>
        </button>
        <button
          id="reset-view"
          class="button button-quiet"
          type="button"
          aria-label="Reset view"
          title="Reset view"
          hidden
        >
          <svg class="button-icon" viewBox="0 0 20 20" aria-hidden="true">
            <path d="M4 4v4h4M4.7 7.3A6 6 0 1 1 4 13" />
          </svg>
          <span class="reset-view-label">Reset view</span>
        </button>
        <button
          id="controls-toggle"
          class="button button-quiet"
          disabled
          type="button"
          aria-controls="controls-panel"
          popovertarget="controls-panel"
          aria-label="Controls"
        >
          <svg class="button-icon" viewBox="0 0 20 20" aria-hidden="true">
            <path d="M4 5h12M7 10h9M4 15h12M7 3v4M13 8v4M8 13v4" />
          </svg>
          <span class="options-label">Controls</span>
        </button>
      </div>
    </header>
    <footer class="statusbar">
      <div id="file-meta" class="file-meta" hidden>
        <span id="file-name"></span>
        <span class="meta-separator" aria-hidden="true"></span>
        <span id="file-stats"></span>
      </div>
    </footer>
    <aside id="controls-panel" class="options-panel" aria-labelledby="options-title" popover="manual">
      <header class="options-header">
        <div>
          <p class="eyebrow" data-example-title></p>
          <h2 id="options-title">Controls</h2>
        </div>
        <button
          id="controls-close"
          class="icon-button"
          type="button"
          aria-label="Close controls"
          popovertarget="controls-panel"
          popovertargetaction="hide"
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="m5 5 10 10M15 5 5 15" />
          </svg>
        </button>
      </header>
      <div class="options-content"></div>
      <footer class="options-footer">
        <span>Changes apply immediately</span>
        <button id="controls-reset" class="text-button" type="button">
          Reset defaults
        </button>
      </footer>
    </aside>
    <div id="performance-tooltip" class="performance-tooltip" role="tooltip" popover="manual"></div>
`;

/**
 * Builds the toolbar, info popover, status bar and Controls panel. The page
 * provides the initial loading card and keeps its own option groups in
 * <template id="example-controls">; `summary` is an optional line under the
 * panel title.
 */
export function mountExampleShell({
  title,
  viewportLabel,
  info,
  summary,
  cameraModes = true,
  onRetry = () => location.reload(),
}) {
  const groups = document.querySelector("#example-controls");
  document.body.insertAdjacentHTML("afterbegin", markup);
  const find = (selector) => document.querySelector(selector);
  find("[data-example-title]").textContent = title;
  const viewport = find("#viewport");
  viewport.setAttribute("aria-label", viewportLabel);
  const help = createCameraHelp(find(".statusbar"), { title, info });
  const cameraHelp = document.querySelector("#example-camera-help");
  if (cameraHelp) {
    help.panel
      .querySelector("section[aria-labelledby=camera-controls-title]")
      .replaceWith(cameraHelp.content);
    cameraHelp.remove();
  }
  if (summary) {
    const line = document.createElement("p");
    line.textContent = summary;
    find("#options-title").after(line);
  }
  find(".options-content").append(groups.content);
  groups.remove();

  const loading = find("#loading-panel");
  const backdrop = find("#loading-backdrop");
  const progress = createLoadingProgress(document);
  const retry = find("#retry");
  const controlsPanel = find("#controls-panel");
  bindControlsPopover(controlsPanel, help.panel);
  retry.addEventListener("click", onRetry);

  return {
    viewport,
    bindCameraMode: createExampleCameraModeSelector(
      find(".example-header"),
      cameraModes,
    ),
    toolbar: find(".toolbar-actions"),
    controlsReset: find("#controls-reset"),
    resetViewButton: find("#reset-view"),
    stats: createPerformanceStats(document),
    showLoading(file) {
      loading.hidden = backdrop.hidden = false;
      retry.hidden = true;
      find("#loading-progress").hidden = false;
      find("#reset-view").hidden = true;
      progress.setName(file.name);
      progress.update(0, file.size, "download");
    },
    /** A SplatMesh onProgress handler that drives the loading card. */
    loadProgress:
      (file) =>
      ({ loaded, total, stage }) =>
        progress.update(
          loaded,
          stage === "download" ? total || file.size : total,
          stage,
        ),
    setLoadingDetail: progress.setDetail,
    showReady(file, numSplats) {
      showFileMeta(find("#file-meta"), file, numSplats);
      progress.reset();
      loading.hidden = backdrop.hidden = true;
      find("#reset-view").hidden = false;
      find("#controls-toggle").disabled = false;
      help.button.hidden = false;
      if (controlsExpanded()) controlsPanel.showPopover();
    },
    showError(error) {
      help.panel.hidePopover();
      help.button.hidden = true;
      loading.hidden = backdrop.hidden = false;
      progress.setDetail(error.message);
      find("#loading-progress").hidden = true;
      retry.hidden = false;
    },
  };
}
