import { restoreControlsPopover } from "./controlsPreference.js";
import { showFileMeta } from "./fileMeta.js";
import { createLoadingProgress } from "./loadingPanel.js";
import { createPerformanceStats } from "./performanceStats.js";

const markup = `
    <main id="viewport"></main>
    <header class="example-header">
      <div class="brand" aria-label="Gaussian Splat Lite viewer">
        <span class="brand-mark" aria-hidden="true"></span>
        <span class="brand-copy">
          <strong>Gaussian Splat <span class="brand-accent">Lite</span></strong>
          <small data-example-title></small>
        </span>
      </div>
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
    <button class="corner-button info-toggle" type="button" popovertarget="example-info" aria-label="About this example" title="About this example">
      <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <circle cx="10" cy="5" r="1.4" />
        <path d="M9 8h2v8H9z" />
      </svg>
    </button>
    <section id="example-info" popover aria-labelledby="info-title">
      <h2 id="info-title" data-example-title></h2>
      <p></p>
    </section>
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
    <p id="backend-message" role="status" hidden></p>
`;

/**
 * Builds the toolbar, info popover, status bar and Controls panel. The page
 * provides the initial loading card and keeps its own option groups in
 * <template id="example-controls">; `summary` is an optional line under the
 * panel title.
 */
export function mountExampleShell({ title, viewportLabel, info, summary }) {
  const groups = document.querySelector("#example-controls");
  document.body.insertAdjacentHTML("afterbegin", markup);
  const find = (selector) => document.querySelector(selector);
  for (const node of document.querySelectorAll("[data-example-title]"))
    node.textContent = title;
  const viewport = find("#viewport");
  viewport.setAttribute("aria-label", viewportLabel);
  find("#example-info p").textContent = info;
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
  retry.addEventListener("click", () => location.reload());

  return {
    viewport,
    toolbar: find(".toolbar-actions"),
    controlsPanel,
    controlsReset: find("#controls-reset"),
    resetViewButton: find("#reset-view"),
    stats: createPerformanceStats(document),
    showLoading(file) {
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
      restoreControlsPopover(controlsPanel);
    },
    showError(error) {
      loading.hidden = backdrop.hidden = false;
      progress.setDetail(error.message);
      find("#loading-progress").hidden = true;
      retry.hidden = false;
    },
  };
}
