(() => {
  const key = "gsl.theme";
  const root = document.documentElement;

  // Apply the palette before first paint, including in embedded viewers.
  try {
    root.dataset.theme =
      window.frameElement?.ownerDocument.documentElement.dataset.theme ??
      localStorage.getItem(key) ??
      "dark";
  } catch {
    root.dataset.theme = "dark";
  }

  function applyTheme(theme, page = document) {
    page.documentElement.dataset.theme = theme;
    for (const button of page.querySelectorAll("#theme button")) {
      button.ariaPressed = String(button.value === theme);
    }
  }

  function selectTheme(event) {
    const theme = event.currentTarget.value;
    applyTheme(theme);
    const preview = document.querySelector("iframe")?.contentDocument;
    if (preview) applyTheme(theme, preview);

    try {
      localStorage.setItem(key, theme);
    } catch {
      // Switching still works when storage is disabled.
    }
  }

  function bindButtons() {
    applyTheme(root.dataset.theme);
    for (const button of document.querySelectorAll("#theme button")) {
      button.addEventListener("click", selectTheme);
    }
  }

  document.addEventListener("readystatechange", bindButtons, { once: true });
  window.addEventListener("storage", (event) => {
    if (event.key === key) applyTheme(event.newValue ?? "dark");
  });
})();
