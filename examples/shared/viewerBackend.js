import { rememberBackend } from "./rendererBackend.js";
import { replaceRenderer } from "./replaceRenderer.js";

export async function switchViewerRenderer(
  backend,
  {
    previous,
    useExamplePreference = false,
    create,
    activate,
    clearModel,
    reload,
    toolbar,
    isDisposed,
    optionsPanel,
    reset,
    renderOptionGroups,
    renderOptionActions,
    replaceDenoiser,
    renderFrame,
    ui,
  },
) {
  if (reset.disabled) return;
  if (previous.backend === backend) {
    if (useExamplePreference)
      rememberBackend(backend, { useExamplePreference });
    return;
  }
  reset.disabled = true;
  optionsPanel.setDisabled("rendererBackend", true);
  let current = previous;
  try {
    const next = await create(backend);
    for (const { options } of renderOptionGroups) {
      for (const { property } of options) {
        if (!renderOptionActions[property])
          next.splats[property] = previous.splats[property];
      }
    }
    await replaceRenderer(previous, next, {
      clearModel,
      toolbar,
      isDisposed,
      activate(state) {
        current = state;
        activate(state, false);
        replaceDenoiser();
      },
    });
    if (isDisposed()) return;
    current.renderer.setAnimationLoop(renderFrame);
    rememberBackend(useExamplePreference ? backend : current.backend, {
      useExamplePreference,
    });
    if (current.backend !== backend)
      ui.showToast("WebGPU is unavailable. Using the WebGL2 fallback.");
    await reload();
  } catch (error) {
    if (!isDisposed())
      ui.showToast(`Could not switch renderer: ${error.message}`);
  } finally {
    if (!isDisposed()) {
      optionsPanel.setValue("rendererBackend", current.backend);
      optionsPanel.setDisabled("rendererBackend", false);
      reset.disabled = false;
    }
  }
}
