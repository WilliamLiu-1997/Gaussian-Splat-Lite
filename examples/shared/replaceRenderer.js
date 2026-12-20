export async function replaceRenderer(
  previous,
  next,
  { clearModel, activate, toolbar, isDisposed },
) {
  if (isDisposed()) {
    await next.dispose();
    return;
  }
  if (previous?.controls && next.controls) {
    next.controls.minDistance = previous.controls.minDistance;
    next.controls.flySpeedMultiplier = previous.controls.flySpeedMultiplier;
  }
  if (previous) clearModel();
  const cleanup = previous?.dispose();
  activate(next);
  // Three's Inspector releases its console hook during renderer disposal.
  await cleanup;
  if (isDisposed()) return;
  next.attachInspector(toolbar);
}
