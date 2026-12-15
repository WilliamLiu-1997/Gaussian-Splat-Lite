import { isWebGPURenderer } from "./rendererUtils.js";
import { compilePasses, passCamera, withRenderTarget } from "./renderPasses.js";
import { resetGenerateTextures } from "./uniforms.js";
import {
  createWebGLAccumulatorTarget,
  getWebGLGenerator,
} from "./webgl/AccumulatorGenerator.js";
import { watchShaderErrors } from "./webgl/shaderErrors.js";

function prepareWarmup(uniforms) {
  // Three binds textures even for a zero-count draw. The last mesh may be disposed.
  resetGenerateTextures(uniforms);
  uniforms.targetCount.value = 0;
  uniforms.modifierParameters.value = null;
}

async function waitForDraws(gl) {
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!sync) throw new Error("Could not fence splat modifier warmup");
  try {
    gl.flush();
    let status;
    do {
      await new Promise((resolve) => setTimeout(resolve, 4));
      status = gl.clientWaitSync(sync, 0, 0);
    } while (status === gl.TIMEOUT_EXPIRED);
    if (status === gl.WAIT_FAILED)
      throw new Error("Failed to wait for splat modifier warmup");
  } finally {
    gl.deleteSync(sync);
  }
}

export async function compileMaterials(
  renderer,
  program,
  sortPasses = [],
  pickPasses = [],
) {
  const generate = (seeds) => [
    getWebGLGenerator(renderer, seeds, program),
    createWebGLAccumulatorTarget(1, 1, 1, seeds),
  ];

  async function warmup(generators, check) {
    try {
      if (isWebGPURenderer(renderer)) {
        for (const [{ uniforms }] of generators) prepareWarmup(uniforms);
      }
      const draws = generators.map(([{ mesh }, target]) => [mesh, target]);
      draws.push(...sortPasses);
      await compilePasses(renderer, [...draws, ...pickPasses]);

      if (check?.error) throw check.error;
      if (program.disposed) return;
      // A regular draw can change the bindings while compilation is pending.
      withRenderTarget(renderer, () => {
        for (const [{ uniforms }] of generators) prepareWarmup(uniforms);
        for (const [mesh, target] of draws) {
          renderer.setRenderTarget(target);
          renderer.render(mesh, passCamera);
        }
      });
      check?.finish();
    } finally {
      check?.dispose();
      for (const [, target] of generators) target.dispose();
    }
  }

  if (!program.items.length) return warmup([generate(false), generate(true)]);

  // Validate custom shaders one variant at a time so an error stops preparation.
  for (const seeds of [false, true]) {
    const pass = generate(seeds);
    await warmup([pass], watchShaderErrors(renderer, pass[0]));
    if (program.disposed) return;
  }
  await waitForDraws(renderer.getContext());
}
