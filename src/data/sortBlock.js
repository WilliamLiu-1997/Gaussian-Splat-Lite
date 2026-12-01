let nextSortBlockId = 0;
export function createSortBlock(centers, keepCenters = true) {
  return {
    id: nextSortBlockId++,
    centers: keepCenters ? centers : undefined,
  };
}
