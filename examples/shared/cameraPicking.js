import { GaussianSplatRenderer } from "gaussian-splat-lite";

async function pickSplats(display, { ray, near, far, layers }) {
  try {
    return await display.pick({
      ray,
      near,
      far,
      filter: (mesh) => layers.test(mesh.layers),
    });
  } catch (error) {
    console.error("Camera GPU picking failed", error);
    return null;
  }
}

export async function pickCameraPoint(scene, raycaster, filter) {
  const { camera, layers } = raycaster;
  const targets = [];
  const displays = [];
  scene.traverse((object) => {
    if (object instanceof GaussianSplatRenderer) {
      if (object.visible && layers.test(object.layers)) displays.push(object);
    } else if (
      object.isMesh ||
      object.isLine ||
      object.isPoints ||
      object.isSprite
    ) {
      targets.push(object);
    }
  });

  const position = camera.position.clone();
  const pending = displays.map((display) => pickSplats(display, raycaster));

  // Raycast ordinary geometry without recursing into Splat meshes in groups.
  const hits = raycaster.intersectObjects(targets, false);
  let closest = filter ? hits.find((hit) => filter(hit, raycaster)) : hits[0];
  for (const hit of await Promise.all(pending)) {
    if (!hit) continue;
    hit.distance = raycaster.ray.origin.distanceTo(hit.point);
    if (closest && hit.distance >= closest.distance) continue;
    if (!filter || filter(hit, raycaster)) closest = hit;
  }
  if (!closest) return null;
  return {
    point: closest.point.clone(),
    distance: position.distanceTo(closest.point),
  };
}
