const key = "gsl.examples.controlsExpanded";

export function controlsExpanded() {
  try {
    return localStorage.getItem(key) !== "false";
  } catch {
    return true;
  }
}

export function rememberControlsExpanded(expanded) {
  try {
    localStorage.setItem(key, String(expanded));
  } catch {
    // The panel still works when browser storage is disabled.
  }
}

export function restoreControlsPopover(panel, cameraHelp) {
  if (controlsExpanded()) panel.showPopover();
  panel.addEventListener("beforetoggle", ({ newState }) =>
    rememberControlsExpanded(newState === "open"),
  );
  window.addEventListener("keydown", (event) => {
    if (
      event.key === "Escape" &&
      !event.defaultPrevented &&
      !cameraHelp.matches(":popover-open") &&
      panel.matches(":popover-open")
    )
      panel.hidePopover();
  });
}
