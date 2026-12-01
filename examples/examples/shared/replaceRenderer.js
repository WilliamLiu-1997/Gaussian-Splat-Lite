import { createRenderer } from "../../shared/exampleRenderer.js";

/**
 * Swap the page to a renderer for `backend` and return it, or undefined when
 * the page was disposed meanwhile. `prepare(next)` runs with the new canvas
 * mounted while the previous renderer still draws; `activate(next)` hands the
 * page over.
 */
export async function replaceRenderer(
  previous,
  backend,
  { scene, camera, onDirty, viewport, toolbar, prepare, activate, isDisposed },
) {
  let next;
  let activated = false;
  try {
    next = await createRenderer(backend, scene, camera, onDirty);
    if (isDisposed()) return;
    if (previous) {
      next.controls.minDistance = previous.controls.minDistance;
      next.controls.flySpeedMultiplier = previous.controls.flySpeedMultiplier;
    }
    next.mount(viewport, null);
    await prepare?.(next);
    if (isDisposed()) return;
    activate(next);
    activated = true;
  } catch (error) {
    if (!isDisposed() && previous && next) {
      previous.mount(viewport, null);
      onDirty();
    }
    throw error;
  } finally {
    if (next && !activated) await next.dispose();
  }

  // The previous Inspector releases its console hook during renderer disposal.
  try {
    await previous?.dispose();
    if (!isDisposed()) next.attachInspector(toolbar);
  } catch (error) {
    console.error("Renderer cleanup or Inspector setup failed", error);
  }
  if (!isDisposed()) return next;
}
