import { Mesh, Scene } from "three";
import { isWebGPURenderer } from "./rendererUtils.js";
import { resetGenerateTextures } from "./uniforms.js";
import {
  createWebGLAccumulatorTarget,
  getWebGLGenerator,
} from "./webgl/AccumulatorGenerator.js";
import { watchShaderErrors } from "./webgl/shaderErrors.js";
import { passCamera, triangle, withWebGLTarget } from "./webgl/textureUtils.js";

const emptyScene = new Scene();

async function compilePasses(renderer, generators, sortPasses) {
  const passes = [...generators, ...sortPasses];
  if (!isWebGPURenderer(renderer)) {
    renderer.setRenderTarget(generators[0][1]);
    const materials = passes.map(([pass]) => pass.mesh.material);
    const mesh = new Mesh(triangle, materials);
    return renderer.compileAsync(mesh, passCamera, emptyScene);
  }

  for (const [{ uniforms }] of generators) prepareWarmup(uniforms);

  // TSL needs each output layout, including both RG and RGBA for Gather.
  const work = passes.map(([{ mesh }, output]) => {
    renderer.setRenderTarget(output);
    return renderer.compileAsync(mesh, passCamera, emptyScene);
  });

  // Keep all targets alive until the last compile finishes.
  const results = await Promise.allSettled(work);
  const failure = results.find((result) => result.status === "rejected");
  if (failure) throw failure.reason;
}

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

async function warmup(renderer, program, generators, sortPasses, check) {
  try {
    await withWebGLTarget(renderer, () =>
      compilePasses(renderer, generators, sortPasses),
    );

    if (check?.error) throw check.error;
    if (program.disposed) return;
    // A regular draw can change the bindings while compilation is pending.
    withWebGLTarget(renderer, () => {
      for (const [{ mesh, uniforms }, target] of generators) {
        renderer.setRenderTarget(target);
        prepareWarmup(uniforms);
        renderer.render(mesh, passCamera);
      }
      for (const [pass, output] of sortPasses) pass.draw(output, []);
    });
    check?.finish();
  } finally {
    check?.dispose();
    for (const [, target] of generators) target.dispose();
  }
}

export async function compileMaterials(renderer, program, sorter) {
  if (program.disposed) return;
  const generate = (seeds) => [
    getWebGLGenerator(renderer, seeds, program),
    createWebGLAccumulatorTarget(1, 1, 1, seeds),
  ];

  if (sorter) {
    const passes = sorter.warmupPasses();
    return warmup(renderer, program, [generate(false), generate(true)], passes);
  }

  // Validate custom shaders one variant at a time so an error stops preparation.
  for (const seeds of [false, true]) {
    const pass = generate(seeds);
    const check = watchShaderErrors(renderer, pass[0]);
    await warmup(renderer, program, [pass], [], check);
    if (program.disposed) return;
  }
  await waitForDraws(renderer.getContext());
}
