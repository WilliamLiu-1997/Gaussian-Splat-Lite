export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = units[0];

  for (let index = 1; value >= 1024 && index < units.length; index += 1) {
    value /= 1024;
    unit = units[index];
  }

  const digits = value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(digits)} ${unit}`;
}

export function showFileMeta(
  element,
  file,
  numSplats,
  { streamed = false } = {},
) {
  const size = file.size > 0 ? ` · ${formatBytes(file.size)}` : "";
  element.querySelector("#file-name").textContent = file.name;
  element.querySelector("#file-stats").textContent = streamed
    ? "Loading visible regions…"
    : `${numSplats.toLocaleString()} splats${size}`;
  element.hidden = false;
}

const formatNumber = new Intl.NumberFormat();

export function formatStreamStats(stats) {
  const percent = Math.floor(stats.loadProgress * 100);
  const progress =
    percent === 100 ? "Current view ready" : `Loading current view ${percent}%`;
  const meshLabel = stats.visibleMeshes === 1 ? "mesh" : "meshes";
  return `${formatNumber.format(stats.visibleSplats)} visible splats · ${formatNumber.format(stats.visibleMeshes)} ${meshLabel} · ${formatBytes(stats.residentCpuBytes)} CPU cached · ${formatBytes(stats.residentGpuBytes)} GPU cached · ${progress}`;
}
