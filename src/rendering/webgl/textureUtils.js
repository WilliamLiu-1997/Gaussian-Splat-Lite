import { QuadMesh } from "three/webgpu";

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

export function withWebGLTarget(renderer, run) {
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
