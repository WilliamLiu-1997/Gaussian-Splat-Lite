import { createCameraHelp } from "../shared/cameraHelp.js";
import { formatStreamStats, showFileMeta } from "../shared/fileMeta.js";
import { createLoadingProgress } from "../shared/loadingPanel.js";
import { createPerformanceStats } from "../shared/performanceStats.js";
import { createToast } from "../shared/toast.js";

export function createViewerUI({
  document = globalThis.document,
  onCancelLoad,
  onResetView,
}) {
  const window = document.defaultView;
  const interfaceRoot = document.querySelector(".interface");
  const toolbarActions = document.querySelector(".toolbar-actions");
  const statusBar = document.querySelector(".statusbar");
  const cameraHelp = createCameraHelp(statusBar);
  const modelControls = document.querySelector("#model-controls");
  const emptyState = document.querySelector("#empty-state");
  const loadUrlButton = document.querySelector("#load-url");
  const sourcePanelBackdrop = document.querySelector("#source-panel-backdrop");
  const sourcePanelToggle = document.querySelector("#source-panel-toggle");
  const sourcePanelClose = document.querySelector("#source-panel-close");
  const sourceAction = emptyState.querySelector(
    "button:not(.source-panel-close)",
  );
  const resetViewButton = document.querySelector("#reset-view");
  const loadingBackdrop = document.querySelector("#loading-backdrop");
  const loadingPanel = document.querySelector("#loading-panel");
  const loadingCancelButton = document.querySelector("#loading-cancel");
  const loadingProgress = createLoadingProgress(document);
  const statusText = document.querySelector("#status-text");
  const fileMeta = document.querySelector("#file-meta");
  const fileStats = document.querySelector("#file-stats");
  const dropOverlay = document.querySelector("#drop-overlay");
  const toast = createToast(document);
  const renderOptionsToggle = document.querySelector("#render-options-toggle");
  const renderOptionsPanel = document.querySelector("#render-options");
  const renderOptionsClose = document.querySelector("#render-options-close");
  const stats = createPerformanceStats(document);

  let hasModel = false;
  let indexingArchive = false;
  const events = new window.AbortController();

  function setRenderOptionsOpen(open) {
    renderOptionsPanel.hidden = !open;
    renderOptionsToggle.setAttribute("aria-expanded", String(open));
    if (open) renderOptionsClose.focus();
  }

  function closeRenderOptions() {
    setRenderOptionsOpen(false);
    renderOptionsToggle.focus();
  }

  function syncBackgroundInteractivity() {
    const sourcePanelOpen = !emptyState.hidden;
    const loading = !loadingPanel.hidden;
    if (sourcePanelOpen || loading) {
      stats.closeTooltip();
      cameraHelp.panel.hidePopover();
    }
    cameraHelp.button.hidden = !hasModel;
    toolbarActions.inert = sourcePanelOpen || loading;
    statusBar.inert = sourcePanelOpen || loading;
    modelControls.hidden = !hasModel;
    modelControls.inert = sourcePanelOpen || loading;
    emptyState.inert = loading;
    loadUrlButton.disabled = loading;
    renderOptionsPanel.inert = loading;
  }

  function setSourcePanelOpen(open, { moveFocus = false } = {}) {
    const shouldOpen = !sourcePanelToggle?.hidden && (open || !hasModel);
    const restoreFocus =
      !shouldOpen && emptyState.contains(document.activeElement);

    if (shouldOpen && !renderOptionsPanel.hidden) {
      setRenderOptionsOpen(false);
    }

    emptyState.hidden = !shouldOpen;
    sourcePanelBackdrop.hidden = !shouldOpen;
    interfaceRoot.classList.toggle("is-source-panel-open", shouldOpen);
    syncBackgroundInteractivity();
    sourcePanelToggle?.setAttribute("aria-expanded", String(shouldOpen));
    if (sourcePanelClose) sourcePanelClose.hidden = !hasModel;

    if (moveFocus && shouldOpen) {
      sourceAction.focus();
    } else if (restoreFocus) {
      (sourcePanelToggle ?? resetViewButton).focus();
    }
  }

  function closeSourcePanel() {
    setSourcePanelOpen(false);
    (sourcePanelToggle ?? resetViewButton).focus();
  }

  function setStatus(message) {
    statusText.textContent = message;
  }

  function showLoading(
    file,
    loaded = 0,
    total = file.size,
    stage = "download",
  ) {
    indexingArchive = stage === "archive";
    if (loadingPanel.hidden) {
      loadingBackdrop.hidden = false;
      loadingPanel.hidden = false;
      syncBackgroundInteractivity();
      loadingCancelButton.focus();
    }
    loadingProgress.setName(file.name);
    loadingProgress.update(loaded, total, stage);
  }

  function clearLoading() {
    loadingProgress.reset();
    loadingBackdrop.hidden = true;
    loadingPanel.hidden = true;
    setSourcePanelOpen(!hasModel);
  }

  function showModelInfo(file, { numSplats, streamed }) {
    hasModel = true;
    resetViewButton.hidden = false;
    showFileMeta(fileMeta, file, numSplats, { streamed });
    setStatus(streamed ? "Streaming visible regions" : "Loaded and ready");
  }

  function clearModelInfo() {
    hasModel = false;
    resetViewButton.hidden = true;
    fileMeta.hidden = true;
    syncBackgroundInteractivity();
  }

  function requestCancelLoad() {
    if (loadingPanel.hidden) return;
    onCancelLoad();
    clearLoading();
    setStatus("Loading canceled");
    if (!emptyState.hidden) sourceAction.focus();
    else (sourcePanelToggle ?? resetViewButton).focus();
  }

  function listen(target, type, handler) {
    target.addEventListener(type, handler, { signal: events.signal });
  }

  if (sourcePanelToggle)
    listen(sourcePanelToggle, "click", () =>
      setSourcePanelOpen(true, { moveFocus: true }),
    );
  if (sourcePanelClose) listen(sourcePanelClose, "click", closeSourcePanel);
  listen(sourcePanelBackdrop, "click", () => {
    if (hasModel) closeSourcePanel();
  });
  listen(loadingCancelButton, "click", requestCancelLoad);
  listen(resetViewButton, "click", onResetView);
  listen(renderOptionsToggle, "click", () =>
    setRenderOptionsOpen(renderOptionsPanel.hidden),
  );
  listen(renderOptionsClose, "click", closeRenderOptions);
  listen(window, "keydown", (event) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    if (cameraHelp.panel.matches(":popover-open")) return;
    if (!loadingPanel.hidden) requestCancelLoad();
    else if (!renderOptionsPanel.hidden) closeRenderOptions();
    else if (!emptyState.hidden && hasModel) closeSourcePanel();
  });

  setSourcePanelOpen(true);

  return {
    showLoading,
    clearLoading,
    showModelInfo,
    clearModelInfo,
    setStatus,
    showToast: toast.show,
    setSourcePanelOpen,
    setDropOverlayVisible(visible) {
      dropOverlay.hidden = !visible;
    },
    updateStats(time, rendered, stream) {
      if (!stats.update(time, rendered) || !stream) return;
      const streamStats = stream.stats;
      fileStats.textContent = formatStreamStats(streamStats);
      if (!loadingPanel.hidden && !indexingArchive)
        loadingProgress.update(streamStats.loadProgress, 1, "stream");
    },
    dispose() {
      stats.dispose();
      events.abort();
      toast.dispose();
    },
  };
}
