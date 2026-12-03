export function showScanCredits(originalSplats, mapCredits = "") {
  document.querySelector(".statusbar").insertAdjacentHTML(
    "beforeend",
    `<div class="scene-credits">
      <span>JastrebiaGora</span> ·
      <span>${originalSplats.toLocaleString()} splats</span> ·
      <span>Scan by <a href="https://www.linkedin.com/in/andrii-shramko/" target="_blank" rel="noreferrer">Andrii Shramko</a>, <a href="https://teleportour.com" target="_blank" rel="noreferrer">Teleportour</a></span>
      ${mapCredits && ` · <span>${mapCredits}</span>`}
    </div>`,
  );
}
