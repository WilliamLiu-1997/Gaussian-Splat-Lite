import { createCameraHelp } from "../../shared/cameraHelp.js";
import { showFileMeta } from "../../shared/fileMeta.js";
import { createLoadingProgress } from "../../shared/loadingPanel.js";
import { createPerformanceStats } from "../../shared/performanceStats.js";
import { createToast } from "../../shared/toast.js";
import {
  controlsExpanded,
  rememberControlsExpanded,
} from "../shared/controlsPreference.js";

export function createExampleUI({
  document = globalThis.document,
  onResetView,
}) {
  const window = document.defaultView;
  const interfaceRoot = document.querySelector(".interface");
  const toolbarActions = document.querySelector(".toolbar-actions");
  const emptyState = document.querySelector("#empty-state");
  const sourcePanelBackdrop = document.querySelector("#source-panel-backdrop");
  const resetViewButton = document.querySelector("#reset-view");
  const loadingBackdrop = document.querySelector("#loading-backdrop");
  const loadingPanel = document.querySelector("#loading-panel");
  const loadingProgress = createLoadingProgress(document);
  const statusText = document.querySelector("#status-text");
  const cameraHelp = createCameraHelp(document.querySelector(".statusbar"));
  const fileMeta = document.querySelector("#file-meta");
  const toast = createToast(document);
  const renderOptionsToggle = document.querySelector("#render-options-toggle");
  const renderOptionsPanel = document.querySelector("#render-options");
  const renderOptionsClose = document.querySelector("#render-options-close");
  const stats = createPerformanceStats(document);

  let hasModel = false;
  const events = new window.AbortController();

  function setRenderOptionsOpen(open) {
    renderOptionsPanel.hidden = !open;
    renderOptionsToggle.setAttribute("aria-expanded", String(open));
  }

  function changeRenderOptionsOpen(open) {
    setRenderOptionsOpen(open);
    rememberControlsExpanded(open);
    (open ? renderOptionsClose : renderOptionsToggle).focus();
  }

  function syncBackgroundInteractivity() {
    const sourcePanelOpen = !emptyState.hidden;
    const loading = !loadingPanel.hidden;
    cameraHelp.button.hidden = !hasModel || sourcePanelOpen || loading;
    if (sourcePanelOpen || loading) {
      stats.closeTooltip();
      cameraHelp.panel.hidePopover();
    }
    toolbarActions.inert = !hasModel || loading;
    emptyState.inert = loading;
    renderOptionsPanel.inert = loading;
  }

  function setStartPanelOpen(open) {
    emptyState.hidden = !open;
    sourcePanelBackdrop.hidden = !open;
    interfaceRoot.classList.toggle("is-source-panel-open", open);
    if (open && !renderOptionsPanel.hidden) setRenderOptionsOpen(false);
    syncBackgroundInteractivity();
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
    loadingBackdrop.hidden = false;
    loadingPanel.hidden = false;
    syncBackgroundInteractivity();
    loadingProgress.setName(file.name);
    loadingProgress.update(loaded, total, stage);
  }

  function clearLoading() {
    loadingProgress.reset();
    loadingBackdrop.hidden = true;
    loadingPanel.hidden = true;
    syncBackgroundInteractivity();
  }

  function showModelInfo(file, numSplats) {
    hasModel = true;
    setStartPanelOpen(false);
    setRenderOptionsOpen(controlsExpanded());
    resetViewButton.hidden = false;
    showFileMeta(fileMeta, file, numSplats);
    setStatus("Loaded and ready");
  }

  function clearModelInfo() {
    hasModel = false;
    resetViewButton.hidden = true;
    fileMeta.hidden = true;
    setRenderOptionsOpen(false);
    setStartPanelOpen(false);
  }

  function listen(target, type, handler) {
    target.addEventListener(type, handler, { signal: events.signal });
  }

  listen(resetViewButton, "click", onResetView);
  listen(renderOptionsToggle, "click", () =>
    changeRenderOptionsOpen(renderOptionsPanel.hidden),
  );
  listen(renderOptionsClose, "click", () => changeRenderOptionsOpen(false));
  listen(window, "keydown", (event) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    if (cameraHelp.panel.matches(":popover-open")) return;
    if (!renderOptionsPanel.hidden) changeRenderOptionsOpen(false);
  });

  syncBackgroundInteractivity();

  return {
    showLoading,
    clearLoading,
    showModelInfo,
    showRetry() {
      setStartPanelOpen(true);
    },
    clearModelInfo,
    setStatus,
    showToast: toast.show,
    updateStats: stats.update,
    dispose() {
      stats.dispose();
      events.abort();
      toast.dispose();
    },
  };
}
