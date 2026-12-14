import { SplatEdit, SplatEditSdf, SplatEditSdfType } from "gaussian-splat-lite";
import { Box3, Box3Helper, Vector3 } from "three";
import { createBoxHandles } from "./boxHandles.js";

export function createClippingBox(scene, camera, state) {
  const edit = new SplatEdit({ invert: true });
  const box = new SplatEditSdf({ type: SplatEditSdfType.BOX, opacity: 0 });
  edit.add(box);

  const accent = getComputedStyle(document.documentElement)
    .getPropertyValue("--viewer-accent-dark")
    .trim();

  // A BOX SDF uses its scale as half-extents.
  const outline = new Box3Helper(
    new Box3(new Vector3(-1, -1, -1), new Vector3(1, 1, 1)),
    accent,
  );
  outline.material.transparent = true;
  outline.material.opacity = 0.8;
  outline.material.depthWrite = false;
  outline.renderOrder = 1;
  box.add(outline);

  outline.raycast = () => {};
  scene.add(edit);
  const handles = createBoxHandles(edit, box, camera, state, accent);

  return {
    updateHandles: handles.update,
    fit(bounds) {
      bounds.getCenter(box.position);
      bounds.getSize(box.scale).multiplyScalar(0.4);
      state.requestFrame();
    },
    dispose() {
      scene.remove(edit);
      handles.dispose();
      outline.dispose();
    },
  };
}
