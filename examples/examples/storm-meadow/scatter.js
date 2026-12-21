const { hypot, min, max } = Math;

/** The nearest the camera comes to ground it can see, in metres. */
export const closest = 7;

// Ground outside the orbit is only seen from across the island.
function range({ near, far }, s) {
  const t = min(1, max(0, (s - far + 1) / 7));
  const distance = 0.75 * near + 0.93 * s + 0.1 * max(0, s - far - 6) ** 2;
  return closest + (distance - closest) * t * t * (3 - 2 * t);
}

function cliff({ at, sea }, x, z) {
  return (
    at(x, z) < sea ||
    hypot(at(x + 0.5, z) - at(x - 0.5, z), at(x, z + 0.5) - at(x, z - 0.5)) >
      1.2
  );
}

// A jittered grid keeps the ground closed even under parted grass.
export function cover(view, visit) {
  const { pivot, reach } = view;
  const step = 0.25;
  for (let j = -reach; j < reach; j += step)
    for (let i = -reach; i < reach; i += step) {
      const x = pivot.x + i,
        z = pivot.z + j;
      if (!cliff(view, x, z)) visit(x, z, step);
    }
}

/** Fill the budget over the whole island, favouring ground seen up close. */
export function scatter(view, out, rand, visit) {
  const { pivot, reach } = view;
  while (out.remaining) {
    const dx = reach * (2 * rand() - 1),
      dz = reach * (2 * rand() - 1);
    const r = range(view, hypot(dx, dz));
    if (rand() * r > closest) continue;
    const x = pivot.x + dx,
      z = pivot.z + dz;
    if (!cliff(view, x, z)) visit(x, z, r);
  }
}
