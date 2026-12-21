import { Mesh } from "three";
import { QuadMesh } from "three/webgpu";
import { isWebGPURenderer, usesNativeWebGPU } from "./rendererUtils.js";

// Share the fullscreen triangle and camera without QuadMesh.render replacing the vertex node.
export const { geometry: triangle, camera: passCamera } = new QuadMesh(null);

// "Identity" vertex shader that just passes through the position.
export const IDENT_VERTEX_SHADER = `
precision highp float;

in vec3 position;

void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export function withRenderTarget(renderer, run) {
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
    return run();
  } finally {
    renderer.setRenderTarget(previous, face, level);
    renderer.setMRT?.(mrt);
    renderer.autoClear = autoClear;
    renderer.xr.enabled = xr;
  }
}

export async function compilePasses(renderer, passes, compute) {
  const work = compute ? [compute] : [];
  withRenderTarget(renderer, () => {
    if (!isWebGPURenderer(renderer)) {
      renderer.setRenderTarget(passes[0][1]);
      const mesh = new Mesh(
        triangle,
        passes.map(([mesh]) => mesh.material),
      );
      work.push(renderer.compileAsync(mesh, passCamera));
      return;
    }

    const device = usesNativeWebGPU(renderer) ? renderer.backend.device : null;
    const { depth, stencil } = renderer;
    // Three can resolve compileAsync even when a pick binding layout is invalid.
    device?.pushErrorScope("validation");
    try {
      for (const [mesh, target, camera = passCamera] of passes) {
        renderer.setRenderTarget(target);
        // Three reads the framebuffer flags even with a target bound.
        renderer.depth = target.depthBuffer;
        renderer.stencil = target.stencilBuffer;
        work.push(renderer.compileAsync(mesh, camera));
      }
    } finally {
      renderer.depth = depth;
      renderer.stencil = stencil;
      if (device)
        work.push(
          device.popErrorScope().then((error) => {
            if (error) throw new Error(error.message);
          }),
        );
    }
  });

  // Keep all targets alive until the last compile finishes.
  const results = await Promise.allSettled(work);
  const failure = results.find((result) => result.status === "rejected");
  if (failure) throw failure.reason;
}
