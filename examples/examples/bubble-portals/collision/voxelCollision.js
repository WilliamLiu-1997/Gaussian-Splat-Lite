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

  // Clip occupied octree blocks to the requested box. Mixed leaves are 4³.
  function* occupiedBlocks(minX, maxX, minY, maxY, minZ, maxZ) {
    const x0 = Math.max(0, minX);
    const x1 = Math.min(nx - 1, maxX);
    const y0 = Math.max(0, minY);
    const y1 = Math.min(ny - 1, maxY);
    const z0 = Math.max(0, minZ);
    const z1 = Math.min(nz - 1, maxZ);
    if (x0 > x1 || y0 > y1 || z0 > z1) return;

    function* visit(node, x, y, z, side) {
      if (node === fullNode || side === 4 || !(node >>> 24)) {
        yield {
          x0: Math.max(x, x0),
          x1: Math.min(x + side - 1, x1),
          y0: Math.max(y, y0),
          y1: Math.min(y + side - 1, y1),
          z0: Math.max(z, z0),
          z1: Math.min(z + side - 1, z1),
          full: node === fullNode,
        };
        return;
      }
      const half = side / 2;
      const mask = node >>> 24;
      let index = node & 0xffffff;
      for (let i = 0; i < 8; i++) {
        if (!(mask & (1 << i))) continue;
        const child = words[index++];
        const cx = x + (i & 1 ? half : 0);
        const cy = y + (i & 2 ? half : 0);
        const cz = z + (i & 4 ? half : 0);
        if (
          cx <= x1 &&
          cx + half > x0 &&
          cy <= y1 &&
          cy + half > y0 &&
          cz <= z1 &&
          cz + half > z0
        )
          yield* visit(child, cx, cy, cz, half);
      }
    }

    yield* visit(words[0], 0, 0, 0, 2 ** (treeDepth + 2));
  }

  function groundHeight(x, top, z, bottom) {
    const ix = Math.floor((x - ox) / size);
    const iz = Math.floor((z - oz) / size);
    const end = Math.max(0, Math.floor((bottom - oy) / size));
    for (let y = Math.min(ny - 1, Math.floor((top - oy) / size)); y >= end; y--)
      if (solid(ix, y, iz)) return oy + (y + 1) * size;
    return Number.NEGATIVE_INFINITY;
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
      for (let ix = x0; ix <= x1; ix++) {
        // Empty blocks covering the column also clear their shared extent along X.
        let clearTo = x1;
        for (let iy = y0; iy <= y1; iy++) {
          if (solid(ix, iy, iz)) return false;
          if (blockNode === emptyNode) {
            iy = ((blockY + 1) << blockShift) - 1;
            clearTo = Math.min(clearTo, ((blockX + 1) << blockShift) - 1);
          } else {
            clearTo = ix;
          }
        }
        ix = clearTo;
      }
    return true;
  }

  function* supportsDisk(x, y, z, reach, step) {
    const x0 = Math.floor((x - reach - ox) / size);
    const x1 = Math.floor((x + reach - ox) / size);
    const z0 = Math.floor((z - reach - oz) / size);
    const z1 = Math.floor((z + reach - oz) / size);
    for (let iz = z0; iz <= z1; iz++) {
      yield;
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
    occupiedBlocks,
    groundHeight,
    hasClearance,
    supportsDisk,
    capsuleIntersect,
  };
}

function distanceToCell(value, min, size) {
  return Math.min(0, value - min) + Math.max(0, value - min - size);
}
