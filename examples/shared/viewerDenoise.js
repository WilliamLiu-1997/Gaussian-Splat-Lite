import { NeuralDenoiseNode, NeuralDenoisePass } from "gaussian-splat-lite";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPipeline } from "three/webgpu";

// The neural denoiser accumulates a still view over 128 frames.
const SETTLE_FRAMES = 128;

/** Neural denoising of stochastic rendering on all three backends. */
export function createViewerDenoise(
  renderer,
  scene,
  camera,
  { mode = "quality", msaa = false } = {},
) {
  const nodeRenderer = renderer.isWebGPURenderer;
  const denoise = nodeRenderer
    ? new NeuralDenoiseNode(scene, camera, mode, msaa)
    : new NeuralDenoisePass(scene, camera, mode, msaa);
  const composer = nodeRenderer ? null : new EffectComposer(renderer);
  const pipeline = composer ?? new RenderPipeline(renderer, denoise);
  const output = nodeRenderer ? null : new OutputPass();

  function setSize() {
    const { width, height } = renderer.domElement;
    composer?.setSize(width, height);
  }

  if (composer) {
    // The canvas dimensions already include the device pixel ratio.
    composer.setPixelRatio(1);
    setSize();
    composer.addPass(denoise);
    composer.addPass(output);
  }
  let remainingFrames = SETTLE_FRAMES;
  return {
    setSize,
    render() {
      pipeline.render();
      remainingFrames = Math.max(0, remainingFrames - 1);
    },
    invalidate() {
      remainingFrames = SETTLE_FRAMES;
    },
    reset() {
      denoise.reset();
      remainingFrames = SETTLE_FRAMES;
    },
    get needsRender() {
      return remainingFrames > 0;
    },
    dispose() {
      pipeline.dispose();
      output?.dispose();
      denoise.dispose();
    },
  };
}
