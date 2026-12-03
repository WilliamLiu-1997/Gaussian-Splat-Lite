import { BufferGeometry, Mesh, OrthographicCamera, Scene } from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { isWebGPURenderer } from "./rendererUtils.js";
import { getFallbackModifierGenerator } from "./webgl-fallback/AccumulatorGenerator.js";
import { compileFallbackMaterial } from "./webgl-fallback/compileMaterials.js";
import {
  createWebGLAccumulatorTarget,
  getWebGLGenerateMaterial,
} from "./webgl/AccumulatorGenerator.js";

const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
const geometry = new BufferGeometry();
const emptyScene = new Scene();
const pending = new WeakMap();

// Three keeps one active render compilation state per WebGPURenderer.
function schedule(renderer, build) {
  if (!isWebGPURenderer(renderer)) return build();
  const previous = pending.get(renderer) ?? Promise.resolve();
  const ready = previous.then(build);
  pending.set(
    renderer,
    ready.catch(() => {}),
  );
  return ready;
}

export function compileModifierMaterials(renderer, program) {
  return schedule(renderer, () => compileGenerateMaterials(renderer, program));
}

function withGenerateTarget(renderer, target, run) {
  const previous = renderer.getRenderTarget();
  const face = renderer.getActiveCubeFace();
  const level = renderer.getActiveMipmapLevel();
  const mrt = renderer.getMRT?.();
  const xr = renderer.xr.enabled;
  const autoClear = renderer.autoClear;
  try {
    renderer.xr.enabled = false;
    renderer.autoClear = false;
    renderer.setMRT?.(null);
    renderer.setRenderTarget(target);
    return run();
  } finally {
    renderer.setRenderTarget(previous, face, level);
    renderer.setMRT?.(mrt);
    renderer.autoClear = autoClear;
    renderer.xr.enabled = xr;
  }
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

async function compileGenerateMaterials(renderer, program) {
  const fallback = isWebGPURenderer(renderer);
  const gl = renderer.getContext();
  for (const seeds of [false, true]) {
    const target = createWebGLAccumulatorTarget(1, 1, 1, seeds);
    try {
      const generator = fallback
        ? getFallbackModifierGenerator(seeds, program)
        : null;
      const material =
        generator?.material ?? getWebGLGenerateMaterial(seeds, program);
      if (generator) {
        await compileFallbackMaterial(renderer, generator.quad, target);
      } else {
        await withGenerateTarget(renderer, target, () =>
          renderer.compileAsync(
            new Mesh(geometry, material),
            camera,
            emptyScene,
          ),
        );
      }

      // The driver can defer its pipeline until a real draw. A zero count skips source reads.
      const { targetCount, modifierParameters } =
        generator?.uniforms ?? material.uniforms;
      withGenerateTarget(renderer, target, () => {
        const count = targetCount.value;
        const parameters = modifierParameters.value;
        try {
          targetCount.value = 0;
          modifierParameters.value = null;
          if (generator) renderer.render(generator.quad, generator.quad.camera);
          else new FullScreenQuad(material).render(renderer);
        } finally {
          modifierParameters.value = parameters;
          targetCount.value = count;
        }
      });
    } finally {
      target.dispose();
    }
  }
  await waitForDraws(gl);
}
