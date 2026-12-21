import { formatBytes } from "./fileMeta.js";

// Approximate overall progress; reserve completion for model initialization.
// A stream reports its own overall progress, which can fall when the view changes.
const stages = {
  archive: [0, 1, "Indexing ZIP"],
  download: [0, 0.7],
  postDecode: [0.7, 0.8, "Post-processing"],
  optimize: [0.8, 0.99, "Optimizing"],
  stream: [0, 1, "Loading current view"],
};
// A stage this table does not list fills the bar by itself.
const unlisted = [0, 0.99, "Loading"];

/** Drives the file name, bar and detail line of a .loading-panel. */
export function createLoadingProgress(document) {
  const name = document.querySelector("#loading-name");
  const track = document.querySelector("#loading-progress");
  const fill = document.querySelector("#loading-progress-fill");
  const detail = document.querySelector("#loading-detail");
  let overall = 0;

  return {
    setName(text) {
      if (name.textContent !== text) name.textContent = text;
    },
    update(loaded, total, stage) {
      if ((stage === "download" || stage === "archive") && loaded === 0)
        overall = 0;
      if (total > 0 && loaded >= 0) {
        const [start, end, label] = stages[stage] ?? unlisted;
        const ratio = Math.min(loaded / total, 1);
        const reached = start + ratio * (end - start);
        overall = stage === "stream" ? reached : Math.max(overall, reached);
        const percent = Math.floor(overall * 100);
        track.setAttribute("aria-valuemin", "0");
        track.setAttribute("aria-valuemax", "100");
        track.setAttribute("aria-valuenow", String(percent));
        if (stage === "download") {
          detail.textContent =
            ratio >= 1
              ? `File received · ${percent}%`
              : `${percent}% · ${formatBytes(loaded)} of ${formatBytes(total)}`;
        } else {
          detail.textContent = `${label} · ${percent}%`;
        }
      } else {
        track.removeAttribute("aria-valuenow");
        detail.textContent =
          loaded > 0
            ? `Downloading… · ${formatBytes(loaded)} received`
            : "Starting download…";
      }
      track.classList.toggle("is-indeterminate", total <= 0 && overall === 0);
      fill.style.transform = `scaleX(${overall})`;
    },
    /** A step after the loader finishes; the bar keeps its place. */
    setDetail(text) {
      detail.textContent = text;
    },
    reset() {
      overall = 0;
      track.classList.remove("is-indeterminate");
      fill.style.transform = "scaleX(0)";
    },
  };
}
