import { createCameraHelp } from "../../shared/cameraHelp.js";
import {
  controlsExpanded,
  rememberControlsExpanded,
} from "../../shared/controlsPreference.js";
import { showFileMeta } from "../../shared/fileMeta.js";
import { createLoadingProgress } from "../../shared/loadingPanel.js";
import { createPerformanceStats } from "../../shared/performanceStats.js";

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
  const toast = document.querySelector("#toast");
  const renderOptionsToggle = document.querySelector("#render-options-toggle");
  const renderOptionsPanel = document.querySelector("#render-options");
  const renderOptionsClose = document.querySelector("#render-options-close");
  const stats = createPerformanceStats(document);

  let hasModel = false;
  let toastFrame;
  let toastTimer;
  let toastHideTimer;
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

  function clearToastTimers() {
    window.cancelAnimationFrame(toastFrame);
    window.clearTimeout(toastTimer);
    window.clearTimeout(toastHideTimer);
  }

  function showToast(message) {
    clearToastTimers();
    toast.textContent = message;
    toast.hidden = false;
    toastFrame = window.requestAnimationFrame(() =>
      toast.classList.add("is-visible"),
    );
    toastTimer = window.setTimeout(() => {
      toast.classList.remove("is-visible");
      toastHideTimer = window.setTimeout(() => {
        toast.hidden = true;
      }, 180);
    }, 4200);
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
    showToast,
    updateStats: stats.update,
    dispose() {
      stats.dispose();
      events.abort();
      clearToastTimers();
      toast.classList.remove("is-visible");
      toast.hidden = true;
    },
  };
}
