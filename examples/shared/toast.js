export function createToast(document) {
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.popover = "manual";
  toast.innerHTML = `<span role="alert"></span><button type="button" aria-label="Dismiss notification">×</button>`;
  document.body.append(toast);

  const message = toast.querySelector("span");
  let timer;
  function hide() {
    clearTimeout(timer);
    toast.hidePopover();
  }
  toast.querySelector("button").addEventListener("click", hide);

  return {
    show(text) {
      clearTimeout(timer);
      toast.showPopover();
      message.textContent = text;
      timer = setTimeout(hide, 4200);
    },
    hide,
    dispose() {
      clearTimeout(timer);
      toast.remove();
    },
  };
}
