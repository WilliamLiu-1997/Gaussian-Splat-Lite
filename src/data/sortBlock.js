let nextSortBlockId = 0;
export function createSortBlock(data, keepCenters = true) {
  return {
    id: nextSortBlockId++,
    centers: keepCenters ? data.sortCenterBlob : undefined,
    xyz: keepCenters ? data.sortCenters : undefined,
  };
}
