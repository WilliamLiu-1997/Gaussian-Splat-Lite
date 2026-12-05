import { Vector3 } from "three";

const emptyNode = -1;
const fullNode = 0xff000000;

async function fetchAsset(url, signal) {
  const response = await fetch(url, { signal });
  if (!response.ok)
    throw new Error(`Failed to load ${url.pathname} (HTTP ${response.status})`);
  return response;
}

/**
 * Loads a v1.1 collision voxel grid (a sparse octree with 4³ leaves) and answers queries
 * about it in world units: ground below a point, capsule contacts, free space, floors.
 */
export async function loadVoxelCollision(url, signal) {
  const binary = new URL(url);
  binary.pathname = binary.pathname.replace(/\.json$/, ".bin");
  const [metadata, buffer] = await Promise.all([
    fetchAsset(url, signal).then((response) => response.json()),
    fetchAsset(binary, signal).then((response) => response.arrayBuffer()),
  ]);
  return createVoxelCollision(metadata, buffer);
}

function createVoxelCollision(metadata, buffer) {
  const { gridBounds, treeDepth, voxelResolution: size, nodeCount } = metadata;
  if (
    metadata.version !== "1.1" ||
    metadata.leafSize !== 4 ||
    buffer.byteLength !== 4 * (nodeCount + metadata.leafDataCount)
  )
    throw new Error("Unsupported or incomplete collision voxel data");

  const words = new Uint32Array(buffer);
  const [ox, oy, oz] = gridBounds.min;
  const [nx, ny, nz] = gridBounds.max.map((max, i) =>
    Math.round((max - gridBounds.min[i]) / size),
  );
  const rank = new Uint8Array(256);
  for (let i = 1; i < rank.length; i++) rank[i] = rank[i >> 1] + (i & 1);

  // Adjacent queries often fall in the same leaf or the same uniform subtree.
  let blockX = -1;
  let blockY = -1;
  let blockZ = -1;
  let blockShift = 2;
  let blockNode;

  function locate(x, y, z) {
    let node = words[0];
    let shift = treeDepth + 2;
    while (shift > 2 && node !== fullNode) {
      const mask = node >>> 24;
      if (!mask) break;
      const bit = --shift;
      const child =
        ((x >> bit) & 1) | (((y >> bit) & 1) << 1) | (((z >> bit) & 1) << 2);
      const flag = 1 << child;
      if (!(mask & flag)) {
        node = emptyNode;
        break;
      }
      node = words[(node & 0xffffff) + rank[mask & (flag - 1)]];
    }
    blockShift = shift;
    blockX = x >> shift;
    blockY = y >> shift;
    blockZ = z >> shift;
    blockNode = node;
  }

  // Integer cell coordinates from gridBounds.min in steps of cellSize; outside the grid is empty.
  function solid(x, y, z) {
    if (x < 0 || x >= nx || y < 0 || y >= ny || z < 0 || z >= nz) return false;
    if (
      x >> blockShift !== blockX ||
      y >> blockShift !== blockY ||
      z >> blockShift !== blockZ
    )
      locate(x, y, z);
    if (blockNode === emptyNode) return false;
    if (blockNode === fullNode) return true;
    const bit = (x & 3) + 4 * (y & 3) + 16 * (z & 3);
    return !!(
      words[nodeCount + 2 * blockNode + (bit >> 5)] &
      (1 << (bit & 31))
    );
  }

  function groundHeight(x, top, z, bottom) {
    const ix = Math.floor((x - ox) / size);
    const iz = Math.floor((z - oz) / size);
    const end = Math.max(0, Math.floor((bottom - oy) / size));
    for (let y = Math.min(ny - 1, Math.floor((top - oy) / size)); y >= end; y--)
      if (solid(ix, y, iz)) return oy + (y + 1) * size;
    return Number.NEGATIVE_INFINITY;
  }

  // Each floor beneath a tall enough air gap has the same chance, including covered storeys.
  function randomFloor(x, z, height) {
    const ix = Math.floor((x - ox) / size);
    const iz = Math.floor((z - oz) / size);
    // Require measured free space inside the scan above a landing.
    if (ix < 0 || ix >= nx || iz < 0 || iz >= nz) return;
    let air = 0;
    let count = 0;
    let floor;
    for (let y = ny - 1; y >= 0; y--) {
      if (!solid(ix, y, iz)) {
        if (blockNode === emptyNode) {
          const bottom = blockY << blockShift;
          air += y - bottom;
          y = bottom;
        }
        air++;
        continue;
      }
      if (air * size >= height) {
        count++;
        if (Math.random() < 1 / count) floor = oy + (y + 1) * size;
      }
      air = 0;
      if (blockNode === fullNode) y = blockY << blockShift;
    }
    return floor;
  }

  const hit = { normal: new Vector3(), depth: 0 };
  function capsuleIntersect({ start, end, radius }) {
    const minX = Math.floor((start.x - radius - ox) / size);
    const maxX = Math.floor((start.x + radius - ox) / size);
    const minY = Math.floor((start.y - radius - oy) / size);
    const maxY = Math.floor((end.y + radius - oy) / size);
    const minZ = Math.floor((start.z - radius - oz) / size);
    const maxZ = Math.floor((start.z + radius - oz) / size);
    hit.depth = 0;
    for (let z = minZ; z <= maxZ; z++) {
      const dz = distanceToCell(start.z, oz + z * size, size);
      for (let x = minX; x <= maxX; x++) {
        const dx = distanceToCell(start.x, ox + x * size, size);
        const horizontalSq = dx * dx + dz * dz;
        if (horizontalSq >= radius * radius) continue;
        for (let y = minY; y <= maxY; y++) {
          if (!solid(x, y, z)) continue;
          const low = oy + y * size;
          const dy =
            Math.max(0, start.y - low - size) + Math.min(0, end.y - low);
          const distance = Math.sqrt(horizontalSq + dy * dy);
          const depth = radius - distance;
          if (distance > 0 && depth > hit.depth) {
            hit.depth = depth;
            hit.normal.set(dx, dy, dz).divideScalar(distance);
          }
        }
      }
    }
    return hit.depth > 0 ? hit : null;
  }

  function hasClearance(x, z, bottom, top, halfWidth) {
    const x0 = Math.max(0, Math.floor((x - halfWidth - ox) / size));
    const x1 = Math.min(nx - 1, Math.floor((x + halfWidth - ox) / size));
    const z0 = Math.max(0, Math.floor((z - halfWidth - oz) / size));
    const z1 = Math.min(nz - 1, Math.floor((z + halfWidth - oz) / size));
    const y0 = Math.max(0, Math.floor((bottom - oy) / size));
    const y1 = Math.min(ny - 1, Math.floor((top - oy) / size));
    for (let iz = z0; iz <= z1; iz++)
      for (let ix = x0; ix <= x1; ix++)
        for (let iy = y0; iy <= y1; iy++) {
          if (solid(ix, iy, iz)) return false;
          if (blockNode === emptyNode) iy = ((blockY + 1) << blockShift) - 1;
        }
    return true;
  }

  function supportsDisk(x, y, z, reach, step) {
    const x0 = Math.floor((x - reach - ox) / size);
    const x1 = Math.floor((x + reach - ox) / size);
    const z0 = Math.floor((z - reach - oz) / size);
    const z1 = Math.floor((z + reach - oz) / size);
    for (let iz = z0; iz <= z1; iz++) {
      const cz = oz + (iz + 0.5) * size;
      for (let ix = x0; ix <= x1; ix++) {
        const cx = ox + (ix + 0.5) * size;
        if ((cx - x) ** 2 + (cz - z) ** 2 > reach * reach) continue;
        if (Math.abs(groundHeight(cx, y + step, cz, y - step) - y) > step)
          return false;
      }
    }
    return true;
  }

  return {
    minY: oy,
    gridBounds,
    cellSize: size,
    solid,
    groundHeight,
    randomFloor,
    hasClearance,
    supportsDisk,
    capsuleIntersect,
  };
}

function distanceToCell(value, min, size) {
  return Math.min(0, value - min) + Math.max(0, value - min - size);
}
