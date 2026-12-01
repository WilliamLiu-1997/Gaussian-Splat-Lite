export function createViewportResize(
  renderer,
  camera,
  maxPixelRatio,
  onDirty,
  onResize,
) {
  let viewport;
  let width = 0;
  let height = 0;
  let pixelRatio = 0;
  let pending = false;

  function requestResize() {
    pending = true;
    onDirty();
  }

  function apply() {
    if (!pending) return;
    pending = false;
    const { clientWidth, clientHeight } = viewport;
    const ratio = Math.min(window.devicePixelRatio, maxPixelRatio);
    if (!clientWidth || !clientHeight) return;
    if (
      clientWidth === width &&
      clientHeight === height &&
      ratio === pixelRatio
    )
      return;

    width = clientWidth;
    height = clientHeight;
    pixelRatio = ratio;
    renderer.setDrawingBufferSize(width, height, ratio);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    onResize?.();
  }

  const observer = new ResizeObserver(requestResize);
  return {
    mount(element) {
      viewport = element;
      observer.observe(element);
      window.addEventListener("resize", requestResize);
      requestResize();
      // A new renderer needs its camera and resolution before loading a scene.
      if (!width) apply();
    },
    apply,
    dispose() {
      observer.disconnect();
      window.removeEventListener("resize", requestResize);
    },
  };
}
